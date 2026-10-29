"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions } = require("./lib/extract-app-functions");

// Aynı slota iki KM siparişi bağlandığında, plan tablosu İLK siparişi gösterir
// ama applyAssignedOrdersToGeneratedPlan siparişleri sırayla uygular ve
// SONUNCUSU casting.diameter'ı belirlerdi. Sonuç: ekranda 254mm görünen KM
// satırı, yazdırma/PDF/görsel/mobil çıktısında eski çapla (127mm) yazılıyor ve
// kullanıcının çap değişiklikleri (ilk siparişe gittiği için) çıktıya hiç
// yansımıyordu. Satır silinip yeniden eklendiğinde sorun kayboluyordu.
function kmOrder(id, slot, diameter) {
    return {
        id,
        customer: "KM",
        diameter,
        length: "6400",
        quality: "6063-A",
        analysis: "",
        note: "",
        assignedSlot: slot,
    };
}

function run(orders) {
    const castings = Array.from({ length: 10 }, (_, i) => ({
        slotNumber: i + 1,
        type: i === 1 ? "own" : "customer",
        diameter: i === 1 ? "127" : "Boş",
    }));
    const fns = loadAppFunctions(["applyAssignedOrdersToGeneratedPlan"], {
        MAX_SLOTS: 10,
        pendingOrders: orders,
        castings,
        manualKmSlots: [],
        diameters: { 127: {}, 178: {}, 203: {}, 254: {} },
        isKmOrder: order => order.customer === "KM",
        upperText: value => String(value || "").toUpperCase(),
        capCustomerLength: length => length,
        getOrderAnalysisValue: order => order.analysis || "",
        getCustomerPlanCode: () => "",
        getKmDefaultQuality: () => "6063-A",
        getKmAnalysis: () => "",
        saveManualKmSlots: () => {},
        planShadowDepth: 0,
        document: { body: { classList: { contains: () => false } } },
        runWithoutUndoRecording: callback => callback(),
        lastUndoSnapshot: null,
        serializeUndoState: () => "",
        savePendingOrders: () => {},
        KM_LENGTH: "6400",
    });
    fns.applyAssignedOrdersToGeneratedPlan();
    return castings[1];
}

test("aynı slottaki ikinci (stale) KM siparişi, ekranda görünen çapı ezmez", () => {
    // Plan tablosunun gösterdiği sipariş dizideki ilk olandır: 254mm.
    const casting = run([kmOrder("km-yeni", 2, "254"), kmOrder("km-stale", 2, "127")]);
    assert.equal(casting.diameter, "254");
    assert.equal(casting.status.includes("254mm"), true);
});

test("tek KM siparişi olan slot normal çalışır", () => {
    const casting = run([kmOrder("km-yeni", 2, "203")]);
    assert.equal(casting.diameter, "203");
});

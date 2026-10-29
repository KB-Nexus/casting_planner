"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions } = require("./lib/extract-app-functions");

// "Satır sayısı" yalnızca bir görünüm ayarıdır. Daha önce, bu sayının
// ötesinde kalan HER sipariş slotundan koparılıyordu; kullanıcı elle yazdığı
// müşteri satırının anında boşalmasına ve bir daha doldurulamamasına yol
// açıyordu (sipariş görünmeyen bir havuza düşüyordu).
function setup({ maxSlots, orders, kmSlots = [] }) {
    const castings = Array.from({ length: 35 }, (_, i) => ({
        slotNumber: i + 1,
        type: "customer",
        diameter: "Boş",
    }));
    const saveCalls = [];
    const kmSaveCalls = [];
    const fns = loadAppFunctions(["applyAssignedOrdersToGeneratedPlan"], {
        MAX_SLOTS: maxSlots,
        pendingOrders: orders,
        castings,
        manualKmSlots: kmSlots,
        diameters: { 127: {}, 152: {}, 178: {}, 203: {}, 254: {} },
        isKmOrder: order => order.customer === "KM",
        upperText: value => String(value || "").toUpperCase(),
        capCustomerLength: length => length,
        getOrderAnalysisValue: order => order.analysis || "",
        getCustomerPlanCode: () => "",
        getKmDefaultQuality: () => "",
        getKmAnalysis: () => "",
        saveManualKmSlots: () => kmSaveCalls.push(true),
        planShadowDepth: 0,
        document: { body: { classList: { contains: () => false } } },
        runWithoutUndoRecording: callback => callback(),
        lastUndoSnapshot: null,
        serializeUndoState: () => "",
        savePendingOrders: () => saveCalls.push(true),
        KM_LENGTH: "6400",
    });
    fns.applyAssignedOrdersToGeneratedPlan();
    return { castings, saveCalls, kmSaveCalls };
}

function customerOrder(slot, customer, isUserTyped) {
    return {
        id: "o-" + slot,
        customer,
        diameter: "152",
        length: "6400",
        quality: "6060-B",
        analysis: "",
        note: "",
        assignedSlot: slot,
        isUserTyped,
    };
}

test("elle yazilan siparis, satir sayisinin otesinde kalsa bile slotunu korur", () => {
    const orders = [customerOrder(19, "LENOX", true)];
    setup({ maxSlots: 18, orders });
    assert.equal(orders[0].assignedSlot, 19, "kullanicinin yazdigi satir slotundan koparilmamali");
    assert.equal(orders[0].customer, "LENOX");
});

test("satir sayisi tekrar buyuyunce elle yazilan siparis yerinde gorunur", () => {
    const orders = [customerOrder(19, "LENOX", true)];
    setup({ maxSlots: 18, orders });
    const { castings } = setup({ maxSlots: 19, orders });
    assert.equal(castings[18].customer, "LENOX");
    assert.equal(castings[18].type, "customer");
});

test("elle yazilmamis siparis, satir sayisinin otesindeyse eskisi gibi temizlenir", () => {
    const orders = [customerOrder(19, "OTOMATIK", false)];
    setup({ maxSlots: 18, orders });
    assert.equal(orders[0].assignedSlot, null);
});

test("gorunur aralikta normal atama etkilenmez", () => {
    const orders = [customerOrder(5, "DEMSAN", true)];
    const { castings } = setup({ maxSlots: 18, orders });
    assert.equal(orders[0].assignedSlot, 5);
    assert.equal(castings[4].customer, "DEMSAN");
});

test("musteri siparisi olan slottaki eski KM isareti temizlenir", () => {
    const orders = [customerOrder(1, "ONAT", true)];
    const kmSlots = [{ slotKey: "slot:1", slotNumber: 1, source: "user", diameter: "203" }];
    const { castings, kmSaveCalls } = setup({ maxSlots: 18, orders, kmSlots });
    assert.equal(kmSaveCalls.length, 1, "artik isaret bir kez kaydedilerek silinmeli");
    assert.equal(castings[0].customer, "ONAT");
});

test("gercek KM satirinin isareti korunur", () => {
    const orders = [customerOrder(2, "KM", true)];
    const kmSlots = [{ slotKey: "slot:2", slotNumber: 2, source: "user", diameter: "178" }];
    setup({ maxSlots: 18, orders, kmSlots });
    assert.equal(kmSlots.length, 1);
});
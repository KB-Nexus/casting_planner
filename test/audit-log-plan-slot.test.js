"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions } = require("./lib/extract-app-functions");

// index.html'deki bir slota müşteri ataması iki farklı yoldan yapılabiliyor:
//  1) Bekleyen sipariş listesinden bir slota atama (assignOrderToSlot)
//  2) Üretim planı tablosunda boş bir "customer" slotuna doğrudan müşteri adı
//     yazmak (updateManualSlotOrderField -> updateAssignedOrderField)
// Aktivite geçmişi loglaması önce sadece 1. yola eklenmişti; 2. yol (asıl
// kullanılan yol) hiç loglanmıyordu. Bu test o hatanın tekrar açılmadığını
// doğrular.

function setupSandbox() {
    const auditCalls = [];
    let baseLotInput = { value: "6741" };

    const mocks = {
        CUSTOMER_DIAMETERS: ["127", "178", "203", "254"],
        diameters: { "127": {}, "178": {}, "203": {}, "254": {} },
        KM_LENGTH: "6400",
        document: { getElementById: (id) => (id === "baseLotNumber" ? baseLotInput : null) },
        localStorage: { getItem: () => "{}" },
        getBaseLotNumber: () => parseInt(baseLotInput.value, 10),
        isFasonMode: () => false,
        window: { networkStore: { logAudit: (action, detail) => auditCalls.push({ action, detail }) } },
        pendingOrders: [],
        manualKmSlots: [],
        completedCastings: [],
        planShadowDepth: 0,
        analysisPortfolio: [],
        saveManualKmSlots: () => {},
        savePendingOrders: () => {},
        refreshOrderAssignmentViews: () => {},
        generatePlan: () => {},
        showAlert: () => {},
        upperText: (v) => String(v || "").toLocaleUpperCase("tr-TR"),
        getKmDefaultQuality: () => "Q",
        getKmAnalysis: () => "A",
        getPriorityDiameter: () => "127",
        capCustomerLength: (v) => v,
        getLengthForDiameter: () => "",
        getCustomerDefaultLength: () => "",
        getAnalysisForDiameter: () => "",
        getNoteForDiameter: () => "",
        getLastCustomerCastingDefaults: () => null,
        findAnalysisEntry: () => null,
        getDefaultAnalysisEntryForCustomer: () => null
    };

    const fns = loadAppFunctions(
        [
            "updateAssignedOrderField",
            "updateManualSlotOrderField",
            "getOrCreateManualOrderForSlot",
            "logAuditEvent",
            "getLotNumberForSlot",
            "getUsedLotNumbers",
            "isKmOrder",
            "applyLastCustomerCastingDefaults",
            "applyCustomerPortfolioDefaultsToOrder",
            "resolveCustomerLengthForDiameter"
        ],
        mocks
    );

    return { ...fns, auditCalls, pendingOrders: mocks.pendingOrders, setBaseLot: (v) => { baseLotInput.value = v; } };
}

test("boş bir plan slotuna doğrudan müşteri adı yazınca aktivite geçmişine 'add:planSlot' düşer", () => {
    const { updateManualSlotOrderField, auditCalls } = setupSandbox();

    updateManualSlotOrderField(9, "customer", "SKYMET");

    assert.equal(auditCalls.length, 1);
    assert.equal(auditCalls[0].action, "add:planSlot");
    assert.match(auditCalls[0].detail, /Lot 6749/);
    assert.match(auditCalls[0].detail, /SKYMET/);
});

test("zaten dolu bir slotun müşteri adını değiştirmek tekrar 'add:planSlot' loglamaz", () => {
    const { updateManualSlotOrderField, updateAssignedOrderField, auditCalls, pendingOrders } = setupSandbox();

    updateManualSlotOrderField(9, "customer", "SKYMET");
    assert.equal(auditCalls.length, 1, "ilk atamada bir kez loglanmalı");

    const order = pendingOrders.find(o => o.assignedSlot === 9);
    updateAssignedOrderField(order.id, "customer", "SKYMET-RENAMED");

    assert.equal(auditCalls.length, 1, "yeniden adlandırma yeni bir 'add:planSlot' üretmemeli");
});

test("boş bırakılan bir alanı silmek (müşteriyi kaldırmak) yeni bir 'add:planSlot' üretmez", () => {
    const { updateManualSlotOrderField, updateAssignedOrderField, auditCalls, pendingOrders } = setupSandbox();

    updateManualSlotOrderField(9, "customer", "SKYMET");
    const order = pendingOrders.find(o => o.assignedSlot === 9);

    updateAssignedOrderField(order.id, "customer", "");
    assert.equal(auditCalls.length, 1, "müşteri adını boşaltmak yeni bir atama loglamamalı");
});

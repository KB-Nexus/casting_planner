"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { loadAppFunctions, extractFunctionSource } = require("./lib/extract-app-functions");

// Gün / saat / ocak sıralaması: otomatik slotlar her zaman zaman sırasında
// kalmalı, yeniden açılan ocak plana hemen dönmeli ve bir döküm onaylanınca
// kalan plan değişmemeli. Gerçek planlama fonksiyonlarının tamamı birlikte
// (sahte sayaç/döngü olmadan) çalıştırılır.

const H = 3600000;
const T0 = Date.parse("2026-11-10T05:00:00.000Z");
const at = hours => new Date(T0 + hours * H).toISOString();

const NAMES = ["getActiveOvens", "computeEffectiveManualSlotCount", "ensureSlotPlanCapacity", "getEditableSlotCount",
    "getSlotPlanOvenCycle", "applySlotPlanTimingToCastings", "pickNextAutoSlot", "getOvenClosureResume",
    "applyPlannedDowntimeShift", "isOvenStoppedByDowntime", "isPlannedDowntimeActive"];

function makePlanner({ slotPlan, closedOvens = [], closures = {}, downtime = null, interval = 12, count = 18, history = [] }) {
    const castings = Array.from({ length: count }, () => ({ scheduledTime: new Date(T0), ovenIndex: 0 }));
    const fns = loadAppFunctions(NAMES, {
        closedOvens, slotPlan, castings,
        plannedDowntime: downtime,
        plannedOvenClosures: closures,
        completedCastings: history,
        planShadowDepth: 0,
        CASTING_INTERVAL: interval,
        MAX_MANUAL_SLOTS: 9,
        saveSlotPlan: () => {},
    });
    const run = () => {
        fns.applySlotPlanTimingToCastings();
        return castings.map(c => ({ oven: c.ovenIndex + 1, h: (c.scheduledTime.getTime() - T0) / H }));
    };
    return { run, manualCount: () => fns.getEditableSlotCount(), slotPlan };
}

function assertSorted(plan, from, label) {
    for (let i = Math.max(1, from); i < plan.length; i++) {
        assert.ok(plan[i].h >= plan[i - 1].h, `${label}: slot ${i + 1} öncekinden erken ${JSON.stringify(plan.slice(0, i + 1))}`);
    }
}

test("yeniden açılan ocak 10. slotu beklemez, elle slotların hemen ardından plana girer", () => {
    // O2 kapalıyken kuyruk yalnızca O3/O1 ile doldu; O2 yeniden açıldı.
    const slotPlan = Array.from({ length: 9 }, (_, i) => ({ ovenIndex: i % 2 === 0 ? 2 : 0, time: at(i * 6) }));
    const planner = makePlanner({ slotPlan });
    assert.equal(planner.manualCount(), 2, "kuyrukta olmayan ocak elle slot sayısını 9'a uzatmamalı");
    const plan = planner.run();
    const firstO2 = plan.findIndex(slot => slot.oven === 2);
    assert.ok(firstO2 >= 2 && firstO2 <= 3, `O2 ilk kez ${firstO2 + 1}. slotta: ${JSON.stringify(plan.slice(0, 6))}`);
    assertSorted(plan, 2, "yeniden açılan ocak");
    assert.deepEqual(planner.run(), plan, "yeniden çizimde plan değişmemeli");
});

test("planlı duruştan sonra ocaklar döngüden farklı sırada dönse de slotlar zaman sırasında kalır", () => {
    // Döngü O1 → O3 → O2; dönüş saatleri O1 60, O2 64, O3 68.
    const slotPlan = [{ ovenIndex: 0, time: at(0) }, { ovenIndex: 2, time: at(4) }, { ovenIndex: 1, time: at(8) }];
    const downtime = { start: at(30), resumeTimes: { 0: at(60), 1: at(64), 2: at(68) }, closedOvens: [], enabled: true };
    const plan = makePlanner({ slotPlan, downtime }).run();
    assertSorted(plan, 3, "planlı duruş");
    const after = plan.filter(slot => slot.h >= 30).slice(0, 6);
    assert.deepEqual(after, [
        { oven: 1, h: 60 }, { oven: 2, h: 64 }, { oven: 3, h: 68 },
        { oven: 1, h: 72 }, { oven: 2, h: 76 }, { oven: 3, h: 80 },
    ]);
});

test("bir slotun saati komşusunun önüne geçince otomatik slotlar yine zaman sırasında", () => {
    // O3 14:00'ten 10:00'a alındı (O2 11:00'in önü).
    const slotPlan = [{ ovenIndex: 0, time: at(2) }, { ovenIndex: 1, time: at(6) }, { ovenIndex: 2, time: at(5) }];
    const plan = makePlanner({ slotPlan, interval: 11 }).run();
    assertSorted(plan, 4, "saat değişikliği");
    assert.deepEqual(plan.slice(3, 6), [{ oven: 1, h: 13 }, { oven: 3, h: 16 }, { oven: 2, h: 17 }]);
});

test("aynı saate denk gelen iki ocağın sırası döküm onayından sonra yer değiştirmez", () => {
    // O2'nin açılışı (25) O1'in dökümüyle çakışıyor: ikisi hep aynı saatte döker.
    const closures = { 1: { start: at(-10), end: at(25), enabled: true } };
    const slotPlan = [{ ovenIndex: 0, time: at(1) }, { ovenIndex: 2, time: at(5) }];
    const first = makePlanner({ slotPlan, closures, interval: 8 });
    const before = first.run();
    const tied = before.filter(slot => slot.h === 25 || slot.h === 33).map(slot => slot.oven);
    assert.deepEqual(tied, [1, 2, 1, 2], JSON.stringify(before));
    // 1. slot onaylanır: kuyruk bir kayar (advanceSlotPlanAfterCompletion'ın yaptığı gibi).
    const shifted = before.slice(1, 10).map(slot => ({ ovenIndex: slot.oven - 1, time: at(slot.h) }));
    const after = makePlanner({ slotPlan: shifted, closures, interval: 8, history: [{ ovenIndex: 0, scheduledTime: at(1) }] }).run();
    assert.deepEqual(after.slice(0, 14), before.slice(1, 15));
});

test("planlı duruşta kapalı kalacak ocağın dökümü onaylanınca kalan plan kaymaz", () => {
    const downtime = { start: at(60), resumeTimes: { 0: at(90), 2: at(94) }, closedOvens: [1], enabled: true };
    const slotPlan = [{ ovenIndex: 1, time: at(0) }, { ovenIndex: 0, time: at(3) }, { ovenIndex: 2, time: at(8) }];
    const before = makePlanner({ slotPlan, downtime, interval: 11 }).run();
    assert.deepEqual(before.slice(3, 5), [{ oven: 2, h: 11 }, { oven: 1, h: 14 }]);
    const shifted = before.slice(1, 10).map(slot => ({ ovenIndex: slot.oven - 1, time: at(slot.h) }));
    const after = makePlanner({ slotPlan: shifted, downtime, interval: 11, history: [{ ovenIndex: 1, scheduledTime: at(0) }] }).run();
    assert.deepEqual(after.slice(0, 12), before.slice(1, 13));
});

test("kullanıcının elle değiştirdiği slot, ocak kuyruktan çıksa da elle kalır", () => {
    const slotPlan = [
        { ovenIndex: 0, time: at(0) }, { ovenIndex: 1, time: at(4) }, { ovenIndex: 0, time: at(12) },
        { ovenIndex: 1, time: at(16), manual: true },
    ];
    const planner = makePlanner({ slotPlan });
    assert.equal(planner.manualCount(), 4);
    const plan = planner.run();
    assert.deepEqual(plan.slice(0, 4), [{ oven: 1, h: 0 }, { oven: 2, h: 4 }, { oven: 1, h: 12 }, { oven: 2, h: 16 }]);
});

// ---- Lot ve Geçmiş Dökümler ----

function makeLotBook(baseLot) {
    const state = { base: baseLot };
    // addCompletedCastingRecord listeyi yeniden atadığı için liste sandbox
    // içinde tutulur ve bir okuyucuyla dışarı verilir.
    const source = ["getLotNumberForSlot", "getUsedLotNumbers", "addCompletedCastingRecord"]
        .map(name => extractFunctionSource(readFileSync(join(__dirname, "..", "index.html"), "utf8"), name)).join("\n");
    const fns = new Function("getBaseLotNumber", `
        let completedCastings = [];
        const planShadowDepth = 0;
        const saveCompletedCastings = () => {}, scheduleCloudHistorySync = () => {};
        ${source}
        return { getLotNumberForSlot, getUsedLotNumbers, addCompletedCastingRecord, list: () => completedCastings };
    `)(() => state.base);
    const plan = ["A", "B", "C", "D"];
    const confirm = slot => {
        const lot = fns.getLotNumberForSlot(slot);
        fns.addCompletedCastingRecord({ id: plan[slot - 1], lot, customer: plan[slot - 1] });
        plan.splice(slot - 1, 1);
        if (slot === 1 && state.base !== null) {
            const used = fns.getUsedLotNumbers(state.base);
            state.base += 1;
            while (used.has(state.base)) state.base += 1;
        }
    };
    return { confirm, records: () => fns.list().map(r => `${r.customer}:${r.lot}`), lotOf: slot => fns.getLotNumberForSlot(slot) };
}

test("1. slot dışındaki slot onaylanınca geçmişten kayıt silinmez ve lot yinelenmez", () => {
    const book = makeLotBook(7150);
    book.confirm(2);                      // B, lot 7151
    assert.equal(book.lotOf(1), "7150");
    assert.equal(book.lotOf(2), "7152", "onaylanan 7151 sıradaki slota yeniden verilmemeli");
    book.confirm(1);                      // A, lot 7150
    assert.equal(book.lotOf(1), "7152", "başlangıç lotu kullanılmış 7151'i atlamalı");
    book.confirm(1);                      // C, lot 7152
    assert.deepEqual(book.records().sort(), ["A:7150", "B:7151", "C:7152"]);
});

test("lot kutusu boşken onaylar önceki kayıtları silmez", () => {
    const book = makeLotBook(null);
    book.confirm(1);
    book.confirm(1);
    book.confirm(1);
    assert.equal(book.records().length, 3);
});

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions } = require("./lib/extract-app-functions");

// Planlı ocak kapatma: kapalı aralıkta o ocağın sırası atlanır, dökümler
// diğer ocaklarla devam eder; ocak açılış anında sıraya geri katılır.
// Kapanış yoksa plan, özellik eklenmeden önceki haliyle birebir aynı olmalı.

const H = 3600000;
const T0 = Date.parse("2026-10-16T08:00:00.000Z");
const at = hours => new Date(T0 + hours * H);

function plan({ closures = {}, count = 9, activeOvens = [0, 1, 2], manualSlotCount = 3, slotPlan, realCycle = false, interval = 9 }) {
    const castings = Array.from({ length: count }, () => ({ scheduledTime: at(0), ovenIndex: 0 }));
    const names = ["applySlotPlanTimingToCastings", "pickNextAutoSlot", "getOvenClosureResume"];
    if (realCycle) names.push("getSlotPlanOvenCycle");
    const mocks = {
            getActiveOvens: () => activeOvens.slice(),
            getEditableSlotCount: () => manualSlotCount,
            applyPlannedDowntimeShift: (ovenIndex, date) => date,
            isOvenStoppedByDowntime: () => false,
            CASTING_INTERVAL: interval,
            MAX_MANUAL_SLOTS: 9,
            saveSlotPlan: () => {},
            plannedOvenClosures: closures,
            slotPlan: slotPlan || [
                { ovenIndex: 0, time: at(0).toISOString() },
                { ovenIndex: 1, time: at(3).toISOString() },
                { ovenIndex: 2, time: at(6).toISOString() },
            ],
            castings,
    };
    if (!realCycle) mocks.getSlotPlanOvenCycle = () => activeOvens.slice();
    const fns = loadAppFunctions(names, mocks);
    fns.applySlotPlanTimingToCastings();
    return castings.map(c => ({ oven: c.ovenIndex + 1, h: (c.scheduledTime.getTime() - T0) / H }));
}

test("kapanış yoksa plan eskisi gibi O1-O2-O3 döngüsüyle ilerler", () => {
    assert.deepEqual(plan({}), [
        { oven: 1, h: 0 }, { oven: 2, h: 3 }, { oven: 3, h: 6 },
        { oven: 1, h: 9 }, { oven: 2, h: 12 }, { oven: 3, h: 15 },
        { oven: 1, h: 18 }, { oven: 2, h: 21 }, { oven: 3, h: 24 },
    ]);
});

test("kayıtlı ama uygulanmayan (kapalı anahtar) kapanış planı değiştirmez", () => {
    const closures = { 1: { start: at(10).toISOString(), end: at(30).toISOString(), enabled: false } };
    assert.deepEqual(plan({ closures }), plan({}));
});

test("Ocak 2 kapalıyken sırası atlanır, açılış anında ilk dökümle geri katılır", () => {
    // Ocak 2: 10. saatte kapanır, 30. saatte açılır.
    const closures = { 1: { start: at(10).toISOString(), end: at(30).toISOString(), enabled: true } };
    const result = plan({ closures, count: 10 });
    assert.deepEqual(result, [
        { oven: 1, h: 0 }, { oven: 2, h: 3 }, { oven: 3, h: 6 },
        { oven: 1, h: 9 },
        // O2'nin 12. saatteki dökümü kapalı aralıkta: atlanır
        { oven: 3, h: 15 }, { oven: 1, h: 18 }, { oven: 3, h: 24 }, { oven: 1, h: 27 },
        // O2 30. saatte açılır ve ilk dökümünü yapar
        { oven: 2, h: 30 },
        { oven: 3, h: 33 },
    ]);
});

test("kapalı aralıkta o ocağa hiç döküm düşmez ve slotlar zaman sırasındadır", () => {
    const closures = { 1: { start: at(10).toISOString(), end: at(30).toISOString(), enabled: true } };
    const result = plan({ closures, count: 20 });
    result.slice(3).forEach(slot => {
        if (slot.oven === 2) assert.ok(slot.h < 10 || slot.h >= 30, `O2 kapalıyken döküm: ${slot.h}. saat`);
    });
    for (let i = 4; i < result.length; i++) {
        assert.ok(result[i].h >= result[i - 1].h, `slot ${i + 1} öncekinden önce: ${JSON.stringify(result.slice(i - 1, i + 1))}`);
    }
});

test("iki ocak aynı anda kapalıysa dökümler tek ocakla devam eder", () => {
    const closures = {
        0: { start: at(8).toISOString(), end: at(40).toISOString(), enabled: true },
        1: { start: at(8).toISOString(), end: at(40).toISOString(), enabled: true },
    };
    const result = plan({ closures, count: 8 });
    const inWindow = result.slice(3).filter(s => s.h >= 8 && s.h < 40);
    assert.ok(inWindow.length > 0);
    assert.ok(inWindow.every(s => s.oven === 3), JSON.stringify(inWindow));
});

test("getOvenClosureResume: aralığın içinde açılış anını, dışında null döner", () => {
    const { getOvenClosureResume } = loadAppFunctions(["getOvenClosureResume"], {
        plannedOvenClosures: { 2: { start: at(10).toISOString(), end: at(20).toISOString(), enabled: true } },
    });
    assert.equal(getOvenClosureResume(2, at(9.99)), null);
    assert.equal(getOvenClosureResume(2, at(10)).getTime(), at(20).getTime());
    assert.equal(getOvenClosureResume(2, at(19.5)).getTime(), at(20).getTime());
    assert.equal(getOvenClosureResume(2, at(20)), null, "açılış anı artık kapalı sayılmaz");
    assert.equal(getOvenClosureResume(0, at(15)), null, "diğer ocaklar etkilenmez");
});

test("normalizeOvenClosures: geçersiz kayıtları ayıklar", () => {
    const { normalizeOvenClosures } = loadAppFunctions(["normalizeOvenClosures"]);
    const result = normalizeOvenClosures({
        0: { start: at(10).toISOString(), end: at(5).toISOString() },
        1: { start: at(10).toISOString(), end: at(20).toISOString() },
        2: { start: "bozuk", end: at(20).toISOString(), enabled: true },
        7: { start: at(1).toISOString(), end: at(2).toISOString() },
    });
    assert.deepEqual(Object.keys(result), ["1"]);
    assert.equal(result[1].enabled, true, "eski kayıtlarda enabled yoksa etkin sayılır");
});

test("kapalı ocak manuel slot penceresini uzatmaz (O1, O3 elle, sonrası otomatik)", () => {
    const closures = { 1: { start: at(-1).toISOString(), end: at(60).toISOString(), enabled: true } };
    const slotPlan = [
        { ovenIndex: 0, time: at(0).toISOString() },
        { ovenIndex: 2, time: at(6).toISOString() },
        { ovenIndex: 0, time: at(9).toISOString() },
        { ovenIndex: 2, time: at(15).toISOString() },
    ];
    const fns = loadAppFunctions(["computeEffectiveManualSlotCount", "getOvenClosureResume"], {
        getActiveOvens: () => [0, 1, 2],
        isPlannedDowntimeActive: () => false,
        plannedDowntime: {},
        plannedOvenClosures: closures,
        MAX_MANUAL_SLOTS: 9,
        slotPlan,
    });
    assert.equal(fns.computeEffectiveManualSlotCount(), 2);
});

test("döküm onaylanınca kayıtlı slot kuyruğunun tamamı kayar, aynı döküm iki kez görünmez", () => {
    const castings = [0, 6, 9, 15, 18, 24].map((h, i) => ({
        slotNumber: i + 1, ovenIndex: i % 2 === 0 ? 0 : 2, scheduledTime: at(h),
    }));
    const slotPlan = castings.map(c => ({ ovenIndex: c.ovenIndex, time: c.scheduledTime.toISOString() }));
    const fns = loadAppFunctions(["advanceSlotPlanAfterCompletion"], {
        getEditableSlotCount: () => 3,
        normalizeSlotPlanForActiveOvens: () => {},
        MAX_MANUAL_SLOTS: 9,
        castings,
        slotPlan,
    });
    fns.advanceSlotPlanAfterCompletion(1);
    const times = slotPlan.slice(0, 5).map(s => (Date.parse(s.time) - T0) / H);
    assert.deepEqual(times, [6, 9, 15, 18, 24]);
});

function manualCount({ slotPlanOvens, stopped = [], downtimeActive = true }) {
    const slotPlan = slotPlanOvens.map((ovenIndex, i) => ({ ovenIndex, time: at(i * 3).toISOString() }));
    const fns = loadAppFunctions(["computeEffectiveManualSlotCount", "getOvenClosureResume"], {
        getActiveOvens: () => [0, 1, 2],
        isPlannedDowntimeActive: () => downtimeActive,
        plannedDowntime: { closedOvens: stopped },
        plannedOvenClosures: {},
        MAX_MANUAL_SLOTS: 9,
        slotPlan,
    });
    return fns.computeEffectiveManualSlotCount();
}

test("planlı duruşta O2 kapalı kalacaksa O3, O1 seçilince 3. slottan itibaren otomatik", () => {
    assert.equal(manualCount({ slotPlanOvens: [2, 0, 2, 0, 2], stopped: [1] }), 2);
});

test("kapalı ocak yokken elle seçilen slot sayısı eskisi gibi 3", () => {
    assert.equal(manualCount({ slotPlanOvens: [0, 1, 2, 0, 1], downtimeActive: false }), 3);
    assert.equal(manualCount({ slotPlanOvens: [1, 2, 1, 0, 1], downtimeActive: false }), 4);
});

test("duruştan önce O2 hâlâ çalışıyorsa ilk slotlarda yer alabilir", () => {
    assert.equal(manualCount({ slotPlanOvens: [0, 1, 2, 0, 2], stopped: [1] }), 3);
});

test("O1 kapalıyken O2, O3 elle seçilince O1 açıldıktan sonra sıra O2-O3-O1 devam eder", () => {
    // Ekran: 1. slot O2 13:00, 2. slot O3 16:00, O1 ertesi gün 20:00'de açılır.
    const closures = { 0: { start: at(-10).toISOString(), end: at(31).toISOString(), enabled: true } };
    const slotPlan = [
        { ovenIndex: 1, time: at(0).toISOString() },
        { ovenIndex: 2, time: at(3).toISOString() },
    ];
    const result = plan({ closures, slotPlan, manualSlotCount: 2, count: 10, realCycle: true, interval: 12 });
    assert.deepEqual(result, [
        { oven: 2, h: 0 }, { oven: 3, h: 3 }, { oven: 2, h: 12 }, { oven: 3, h: 15 },
        { oven: 2, h: 24 }, { oven: 3, h: 27 }, { oven: 1, h: 31 },
        { oven: 2, h: 36 }, { oven: 3, h: 39 }, { oven: 1, h: 43 },
    ]);
});
test("O1 açılışı herhangi bir saatte olsa da slotlar zaman sırasında kalır", () => {
    const slotPlan = [
        { ovenIndex: 1, time: at(0).toISOString() },
        { ovenIndex: 2, time: at(3).toISOString() },
    ];
    for (const end of [4, 12, 15, 18, 24, 26, 27, 28, 36, 40]) {
        const closures = { 0: { start: at(-10).toISOString(), end: at(end).toISOString(), enabled: true } };
        const result = plan({ closures, slotPlan, manualSlotCount: 2, count: 10, realCycle: true, interval: 12 });
        result.slice(1).forEach((slot, i) => {
            assert.ok(slot.h >= result[i].h, `açılış ${end}: ${JSON.stringify(result)}`);
        });
        const o1 = result.find(slot => slot.oven === 1);
        assert.equal(o1.h, Math.max(end, 3), `açılış ${end}: O1 açılışta sıraya katılmalı`);
    }
});
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions } = require("./lib/extract-app-functions");

// Planlı duruş: "çalışmanın başladığı an" yok; her ocağın duruşu kendi ilk
// döküm anında biter. "Kapalı kalacak" işaretlenen ocak duruştan sonra hiç
// döküm almaz, plan diğer ocaklarla devam eder.

const H = 3600000;
const T0 = Date.parse("2026-10-17T08:00:00.000Z");
const at = hours => new Date(T0 + hours * H);

function plan(downtime, count = 9) {
    const castings = Array.from({ length: count }, () => ({ scheduledTime: at(0), ovenIndex: 0 }));
    const fns = loadAppFunctions(
        ["applySlotPlanTimingToCastings", "pickNextAutoSlot", "applyPlannedDowntimeShift",
            "isOvenStoppedByDowntime", "isPlannedDowntimeActive", "getOvenClosureResume"],
        {
            getActiveOvens: () => [0, 1, 2],
            getEditableSlotCount: () => 3,
            getSlotPlanOvenCycle: () => [0, 1, 2],
            CASTING_INTERVAL: 9,
            MAX_MANUAL_SLOTS: 9,
            saveSlotPlan: () => {},
            plannedDowntime: downtime,
            plannedOvenClosures: {},
            slotPlan: [
                { ovenIndex: 0, time: at(0).toISOString() },
                { ovenIndex: 1, time: at(3).toISOString() },
                { ovenIndex: 2, time: at(6).toISOString() },
            ],
            castings,
        }
    );
    fns.applySlotPlanTimingToCastings();
    return castings.map(c => ({ oven: c.ovenIndex + 1, h: (c.scheduledTime.getTime() - T0) / H }));
}

test("her ocak duruştan sonra kendi ilk döküm saatinden devam eder", () => {
    const result = plan({
        start: at(10).toISOString(),
        resumeTimes: { 0: at(40).toISOString(), 1: at(43).toISOString(), 2: at(46).toISOString() },
        closedOvens: [],
        enabled: true,
    });
    assert.deepEqual(result.slice(3, 9), [
        { oven: 1, h: 9 },
        // Duruştan sonra önce açılan ocak önce gelir; slotlar zaman sırasında kalır.
        { oven: 1, h: 40 }, { oven: 2, h: 43 }, { oven: 3, h: 46 }, { oven: 1, h: 49 }, { oven: 2, h: 52 },
    ]);
});

test("kapalı kalacak işaretlenen ocak duruştan sonra hiç döküm almaz", () => {
    const result = plan({
        start: at(10).toISOString(),
        resumeTimes: { 0: at(40).toISOString(), 2: at(43).toISOString() },
        closedOvens: [1],
        enabled: true,
    }, 12);
    const after = result.filter(s => s.h >= 10);
    assert.ok(after.length >= 6);
    assert.ok(after.every(s => s.oven !== 2), JSON.stringify(after));
    assert.deepEqual(after.slice(0, 4), [{ oven: 1, h: 40 }, { oven: 3, h: 43 }, { oven: 1, h: 49 }, { oven: 3, h: 52 }]);
    for (let i = 1; i < after.length; i++) assert.ok(after[i].h >= after[i - 1].h, "slotlar zaman sırasında");
});

test("kapalı (uygulanmayan) planlı duruş planı değiştirmez", () => {
    const off = plan({ start: at(10).toISOString(), resumeTimes: { 0: at(40).toISOString() }, closedOvens: [1], enabled: false });
    const none = plan(null);
    assert.deepEqual(off, none);
});

test("normalizePlannedDowntime: eski kayıttaki 'çalışmanın başladığı an' ilk döküm sayılır", () => {
    const { normalizePlannedDowntime } = loadAppFunctions(["normalizePlannedDowntime"]);
    const legacy = normalizePlannedDowntime({
        start: at(10).toISOString(),
        end: at(30).toISOString(),
        resumeTimes: { 0: at(33).toISOString(), 1: at(20).toISOString() },
        enabled: true,
    });
    assert.equal(legacy.resumeTimes[0], at(33).toISOString(), "sonraki ocak saati korunur");
    assert.equal(legacy.resumeTimes[1], at(30).toISOString(), "başlama anından önceki saat, başlama anına çekilir");
    assert.equal(legacy.resumeTimes[2], at(30).toISOString(), "saati olmayan ocak başlama anından başlar");
    assert.deepEqual(legacy.closedOvens, []);
    assert.equal("end" in legacy, false);

    const fresh = normalizePlannedDowntime({ start: at(10).toISOString(), resumeTimes: { 0: at(30).toISOString() }, closedOvens: [1, 1, 5] });
    assert.deepEqual(fresh.closedOvens, [1]);
    assert.equal(fresh.enabled, true);
    assert.equal(normalizePlannedDowntime({ start: "bozuk" }), null);
    assert.equal(normalizePlannedDowntime({ start: at(10).toISOString(), resumeTimes: { 0: at(5).toISOString() } }), null);
});

test("getSlotPlanOvenCycle: döngü her ocağı tam bir kez içerir (O3, O1, O1 tohumu)", () => {
    const run = seed => loadAppFunctions(["getSlotPlanOvenCycle"], {
        getEditableSlotCount: () => 3,
        slotPlan: seed.map(ovenIndex => ({ ovenIndex, time: "2026-10-17T08:00:00.000Z" })),
    }).getSlotPlanOvenCycle([0, 1, 2]);
    const cycle = run([2, 0, 0]);
    assert.deepEqual(cycle.slice().sort(), [0, 1, 2], JSON.stringify(cycle));
    // Eskiden doğru çalışan "2-3-2" dizilimi aynı kalır.
    assert.deepEqual(run([1, 2, 1]), [0, 2, 1]);
});

test("ilk döküm saatlerine göre sıralanır: O1 04:00, O2 08:00, O3 12:00", () => {
    const result = plan({
        start: at(10).toISOString(),
        resumeTimes: { 0: at(40).toISOString(), 1: at(44).toISOString(), 2: at(48).toISOString() },
        closedOvens: [],
        enabled: true,
    }, 10);
    assert.deepEqual(result.slice(4), [
        { oven: 1, h: 40 }, { oven: 2, h: 44 }, { oven: 3, h: 48 },
        { oven: 1, h: 49 }, { oven: 2, h: 53 }, { oven: 3, h: 57 },
    ]);
});

test("ilk döküm saatlerine göre sıralanır: O3 en erken açılırsa önce O3 gelir", () => {
    const result = plan({
        start: at(10).toISOString(),
        resumeTimes: { 2: at(40).toISOString(), 0: at(44).toISOString(), 1: at(48).toISOString() },
        closedOvens: [],
        enabled: true,
    }, 10);
    assert.deepEqual(result.slice(4), [
        { oven: 3, h: 40 }, { oven: 1, h: 44 }, { oven: 2, h: 48 },
        { oven: 3, h: 49 }, { oven: 1, h: 53 }, { oven: 2, h: 57 },
    ]);
});

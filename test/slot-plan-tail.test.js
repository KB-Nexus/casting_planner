"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions } = require("./lib/extract-app-functions");

// Bir ocak kapatılınca manuel slot sayısı düşer ve slotPlan'ın kuyruğundaki
// kayıtlar kullanılmaz hale gelir. Bu kayıtlar hiçbir yerde güncellenmediği
// için aylarca eskimiş halde kalıyor, ocak yeniden açılıp manuel slot sayısı
// büyüyünce de çok eski tarihler plana geri geliyordu.
function setup({ manualSlotCount, activeOvens, slotPlan, castings }) {
    const saveCalls = [];
    const fns = loadAppFunctions(["applySlotPlanTimingToCastings", "pickNextAutoSlot"], {
        getActiveOvens: () => activeOvens.slice(),
        getEditableSlotCount: () => manualSlotCount,
        getSlotPlanOvenCycle: () => activeOvens.slice(),
        applyPlannedDowntimeShift: (ovenIndex, date) => date,
        getOvenClosureResume: () => null,
        isOvenStoppedByDowntime: () => false,
        plannedOvenClosures: {},
        CASTING_INTERVAL: 5,
        MAX_MANUAL_SLOTS: 9,
        saveSlotPlan: () => saveCalls.push(true),
        slotPlan,
        castings,
    });
    return { applySlotPlanTimingToCastings: fns.applySlotPlanTimingToCastings, saveCalls };
}

function makeCastings(count) {
    return Array.from({ length: count }, () => ({
        scheduledTime: new Date("2026-01-01T00:00:00.000Z"),
        ovenIndex: 0,
    }));
}

test("slotPlan kuyrugu hesaplanan planla esitlenir (eski tarihler kalmaz)", () => {
    const slotPlan = [
        { ovenIndex: 0, time: "2026-09-10T17:00:00.000Z" },
        { ovenIndex: 2, time: "2026-09-11T00:00:00.000Z" },
        // Ocak kapaliyken kullanilmayan, aylar oncesine ait bayat kayitlar:
        { ovenIndex: 2, time: "2026-07-28T10:00:00.000Z" },
        { ovenIndex: 0, time: "2026-07-29T01:00:00.000Z" },
    ];
    const castings = makeCastings(4);
    const { applySlotPlanTimingToCastings, saveCalls } = setup({
        manualSlotCount: 2,
        activeOvens: [0, 2],
        slotPlan,
        castings,
    });

    applySlotPlanTimingToCastings();

    // Ilk iki slot manuel: slotPlan'dan gelir ve degismez.
    assert.equal(slotPlan[0].time, "2026-09-10T17:00:00.000Z");
    assert.equal(slotPlan[1].time, "2026-09-11T00:00:00.000Z");

    // Kuyruk artik hesaplanan (ekranda gorunen) plana esit; temmuz tarihleri yok.
    assert.equal(slotPlan[2].time, castings[2].scheduledTime.toISOString());
    assert.equal(slotPlan[3].time, castings[3].scheduledTime.toISOString());
    assert.equal(slotPlan[2].ovenIndex, castings[2].ovenIndex);
    assert.equal(slotPlan[3].ovenIndex, castings[3].ovenIndex);
    assert.ok(slotPlan[2].time.startsWith("2026-09"));
    assert.ok(slotPlan[3].time.startsWith("2026-09"));
    assert.equal(saveCalls.length, 1);
});

test("kuyruk zaten guncelse slotPlan tekrar kaydedilmez", () => {
    const slotPlan = [
        { ovenIndex: 0, time: "2026-09-10T17:00:00.000Z" },
        { ovenIndex: 2, time: "2026-09-11T00:00:00.000Z" },
        { ovenIndex: 2, time: "2026-07-28T10:00:00.000Z" },
    ];
    const castings = makeCastings(3);
    const { applySlotPlanTimingToCastings, saveCalls } = setup({
        manualSlotCount: 2,
        activeOvens: [0, 2],
        slotPlan,
        castings,
    });

    applySlotPlanTimingToCastings();
    assert.equal(saveCalls.length, 1);

    // Ikinci cagri hicbir sey degistirmemeli: her yeniden cizimde kaydetmek
    // gereksiz buluta yazma zincirini tetikler.
    applySlotPlanTimingToCastings();
    assert.equal(saveCalls.length, 1);
});

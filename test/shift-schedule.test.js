"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions, makeFixedDate } = require("./lib/extract-app-functions");
const { loadShiftFunctions, loadShiftNormalizer } = require("./lib/shift-schedule");

// Günlük kullanım 24 saatlik (çift vardiya) tüketimdir. Tek vardiyalı
// günlerde gece (gündüz bitişi -> ertesi sabah gündüz başlangıcı), "Yok"
// günlerinde tüm gün stok tükenmez. Gece vardiyası başladığı güne aittir.

const at = iso => new Date(iso);

test("Vardiya: varsayılan takvimde (her gün çift) tüketim eskisi gibi doğrusal", () => {
    const { getShiftWorkingHoursBetween, getShiftConsumption, getStockEmptyInfo } = loadShiftFunctions();
    assert.equal(getShiftWorkingHoursBetween("254", at("2026-12-02T08:00:00"), at("2026-12-03T08:00:00")), 24);
    assert.equal(getShiftConsumption("254", 13, at("2026-12-02T08:00:00"), at("2026-12-02T14:00:00")), 13 * 6 / 24);
    const info = getStockEmptyInfo("254", 13, 13, at("2026-12-02T08:00:00"));
    assert.equal(info.emptyTime.getTime(), at("2026-12-03T08:00:00").getTime());
    assert.equal(info.days, 1);
});

test("Vardiya: tek vardiyalı günde gece tüketim olmaz", () => {
    const { getShiftWorkingHoursBetween, getShiftConsumption } = loadShiftFunctions({
        days: { "2026-12-02": "single" }
    });
    // 02.12 gündüz 12 saat, gece (20:00 -> 03.12 08:00) yok.
    assert.equal(getShiftWorkingHoursBetween("254", at("2026-12-02T08:00:00"), at("2026-12-03T08:00:00")), 12);
    assert.equal(getShiftWorkingHoursBetween("254", at("2026-12-02T20:00:00"), at("2026-12-03T08:00:00")), 0);
    assert.equal(getShiftConsumption("254", 36, at("2026-12-02T08:00:00"), at("2026-12-03T08:00:00")), 18);
    // 03.12 varsayılan (çift): 08:00'dan sonra tekrar tükenir.
    assert.equal(getShiftWorkingHoursBetween("254", at("2026-12-03T06:00:00"), at("2026-12-03T10:00:00")), 2);
});

test("Vardiya: bugün çift, yarın tek -> bu gece çalışılır, yarın gece çalışılmaz", () => {
    const { getShiftWorkingHoursBetween } = loadShiftFunctions({
        days: { "2026-12-03": "single", "2026-12-04": "single" }
    });
    // 02.12 çift (24) + 03.12 tek (12) + 04.12 tek (12) = 48
    assert.equal(getShiftWorkingHoursBetween("254", at("2026-12-02T08:00:00"), at("2026-12-05T08:00:00")), 48);
    // Sabahın erken saatleri önceki günün gecesine aittir: 03.12 02:00-08:00, 02.12 gecesi (çift).
    assert.equal(getShiftWorkingHoursBetween("254", at("2026-12-03T02:00:00"), at("2026-12-03T08:00:00")), 6);
    // 04.12 02:00-08:00, 03.12 gecesi (tek) -> çalışma yok.
    assert.equal(getShiftWorkingHoursBetween("254", at("2026-12-04T02:00:00"), at("2026-12-04T08:00:00")), 0);
});

test("Vardiya: varsayılan tek, seçilen gün çift", () => {
    const { getShiftWorkingHoursBetween } = loadShiftFunctions({
        defaultMode: "single",
        days: { "2026-12-03": "double" }
    });
    // 02.12 tek (12) + 03.12 çift (24) = 36
    assert.equal(getShiftWorkingHoursBetween("254", at("2026-12-02T08:00:00"), at("2026-12-04T08:00:00")), 36);
});

test("Vardiya: 'Yok' gününde hiç tüketim olmaz", () => {
    const { getShiftWorkingHoursBetween } = loadShiftFunctions({
        days: { "2026-12-06": "off" }
    });
    // 05.12 gecesi (çift) 06.12 08:00'a kadar sürer; 06.12 tüm gün ve gecesi yok.
    assert.equal(getShiftWorkingHoursBetween("254", at("2026-12-06T00:00:00"), at("2026-12-07T08:00:00")), 8);
});

test("Vardiya: stok bitişi çalışılmayan saatleri atlar", () => {
    const { getStockEmptyInfo } = loadShiftFunctions({ defaultMode: "single" });
    // 13 ton, günde 13 ton (saatte 0,54): 02.12 08-20 arası 6,5 ton, gece yok,
    // 03.12 08-20 arası kalan 6,5 ton -> 03.12 20:00'de biter.
    const info = getStockEmptyInfo("254", 13, 13, at("2026-12-02T08:00:00"));
    assert.equal(info.emptyTime.getTime(), at("2026-12-03T20:00:00").getTime());
    assert.equal(info.days, 1.5);

    // Gece başlarsa sabah 08:00'e kadar beklenir.
    const night = getStockEmptyInfo("254", 13 / 24, 13, at("2026-12-02T22:00:00"));
    assert.equal(night.emptyTime.getTime(), at("2026-12-03T09:00:00").getTime());
});

test("Vardiya: kullanım yoksa stok bitmez, stok yoksa hemen biter", () => {
    const { getStockEmptyInfo } = loadShiftFunctions({ defaultMode: "single" });
    assert.equal(getStockEmptyInfo("254", 10, 0, at("2026-12-02T08:00:00")).emptyTime, null);
    assert.equal(getStockEmptyInfo("254", 10, 0, at("2026-12-02T08:00:00")).days, Number.POSITIVE_INFINITY);
    assert.equal(getStockEmptyInfo("254", 0, 13, at("2026-12-02T08:00:00")).days, 0);
});

test("Vardiya: kayıt düzeltilir (bozuk saat, bilinmeyen mod, bozuk JSON)", () => {
    const normalizeShiftSchedule = loadShiftNormalizer();
    const empty = normalizeShiftSchedule("bozuk");
    assert.equal(empty.dayStart, "08:00");
    assert.equal(empty.dayEnd, "20:00");
    assert.deepEqual(empty.diameters["254"], { defaultMode: "double", days: {} });
    const fixed = normalizeShiftSchedule({
        dayStart: "20:00",
        dayEnd: "08:00",
        diameters: {
            "254": { defaultMode: "off", days: { "2026-12-02": "single", "2026-12-03": "gece", "dün": "off" } },
            "999": { defaultMode: "single" }
        }
    });
    assert.equal(fixed.dayStart, "08:00");
    assert.equal(fixed.dayEnd, "20:00");
    assert.deepEqual(fixed.diameters["254"], { defaultMode: "double", days: { "2026-12-02": "single" } });
    assert.deepEqual(Object.keys(fixed.diameters), ["127", "178", "203", "254"]);
});

test("Vardiya: eski tek takvimli kayıt her çapa kopyalanır", () => {
    const fixed = loadShiftNormalizer()({ defaultMode: "single", days: { "2026-12-02": "off" } });
    ["127", "178", "203", "254"].forEach(diameter => {
        assert.deepEqual(fixed.diameters[diameter], { defaultMode: "single", days: { "2026-12-02": "off" } });
    });
});

test("Vardiya: her çapın takvimi ayrıdır (254 tek, diğerleri çift)", () => {
    const { getShiftWorkingHoursBetween, getStockEmptyInfo } = loadShiftFunctions({
        diameters: { "254": { defaultMode: "single" }, "178": { days: { "2026-12-02": "off" } } }
    });
    const from = at("2026-12-02T08:00:00");
    const to = at("2026-12-03T08:00:00");
    assert.equal(getShiftWorkingHoursBetween("254", from, to), 12);
    assert.equal(getShiftWorkingHoursBetween("127", from, to), 24);
    assert.equal(getShiftWorkingHoursBetween("203", from, to), 24);
    assert.equal(getShiftWorkingHoursBetween("178", from, to), 0);
    // 254: 02.12 08-20 (18 ton) + 03.12 08-20 (18 ton) -> 03.12 20:00, 1,5 gün.
    assert.equal(getStockEmptyInfo("127", 36, 36, from).days, 1);
    assert.equal(getStockEmptyInfo("254", 36, 36, from).days, 1.5);
});

test("Stok ihtiyacı: tek vardiyalı gecede tüketim sayılmaz", () => {
    const now = new Date("2026-12-02T20:00:00");
    const { getStockNeedRowsData } = loadAppFunctions(["getStockNeedRowsData"], {
        ...loadShiftFunctions({ days: { "2026-12-02": "single" } }),
        Date: makeFixedDate(now.toISOString()),
        diameters: { "127": { daily_usage: 13 } },
        stocks: { "127": 6.5 }, // 08:00'deki stok
        getStockExtraAmount: () => 0,
        getStockBaseTime: () => new Date("2026-12-02T08:00:00"),
        OUR_CASTING_AMOUNT: 27
    });
    // 08-20 arası 6,5 ton tükendi -> 0 ton. Gece çalışma yok: sabah 08:00'e kadar ihtiyaç yok.
    const [untilMorning] = getStockNeedRowsData(new Date("2026-12-03T08:00:00"));
    assert.equal(untilMorning.kmCount, 0);
    // Sabah 09:00'a kadar 1 saatlik tüketim gerekir.
    const [untilNine] = getStockNeedRowsData(new Date("2026-12-03T09:00:00"));
    assert.equal(untilNine.kmCount, 1);
});

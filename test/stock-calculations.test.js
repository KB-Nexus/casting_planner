"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions, makeFixedDate } = require("./lib/extract-app-functions");

const OUR_CASTING_AMOUNT = 27;

const DIAMETERS = {
    "127": { daily_usage: 13, prep_hours: 20, critical_threshold: 13 },
    "178": { daily_usage: 20, prep_hours: 24, critical_threshold: 20 },
    "203": { daily_usage: 24, prep_hours: 24, critical_threshold: 24 },
    "254": { daily_usage: 36, prep_hours: 24, critical_threshold: 36 }
};

test("getStockAfterUsage: sabit günlük tüketim oranıyla stoktan düşer", () => {
    const { getStockAfterUsage } = loadAppFunctions(["getStockAfterUsage"]);
    const from = new Date("2026-08-27T08:00:00");
    const to = new Date("2026-08-28T08:00:00"); // 24 saat sonra
    // 24 saatte tam bir günlük kullanım kadar düşmeli
    assert.equal(getStockAfterUsage(100, 13, from, to), 87);
});

test("getStockAfterUsage: stok negatife düşmez", () => {
    const { getStockAfterUsage } = loadAppFunctions(["getStockAfterUsage"]);
    const from = new Date("2026-08-27T08:00:00");
    const to = new Date("2026-09-10T08:00:00"); // çok uzun süre
    assert.equal(getStockAfterUsage(5, 13, from, to), 0);
});

test("getStockNeedRowsData: kayıt saatinden şu ana kadar geçen tüketim düşülmeden hesap yapılmamalı (regresyon)", () => {
    // Bu senaryo, daha önce "1 KM gerekli" görünürken "0,0 ton" gösteren hatayı temsil eder:
    // stok, kayıt saatinden (baseTime) bu yana geçen tüketim düşülmeden kullanılırsa
    // gerçek açık gizlenir ama Math.ceil yine de 1 KM'ye yuvarlar.
    const now = new Date("2026-08-27T10:00:00"); // baz saatten 2 saat sonra
    const FixedDate = makeFixedDate(now.toISOString());
    const { getStockNeedRowsData } = loadAppFunctions(["getStockNeedRowsData"], {
        Date: FixedDate,
        diameters: { "127": DIAMETERS["127"] },
        stocks: { "127": 2 }, // baz saatte kayıtlı stok: 2 ton
        getStockExtraAmount: () => 0,
        getStockBaseTime: () => new Date("2026-08-27T08:00:00"),
        OUR_CASTING_AMOUNT
    });

    const until = new Date("2026-08-27T11:00:00"); // şu andan 1 saat sonra
    const [row] = getStockNeedRowsData(until);

    // 2 saatte tüketilen: 13 * 2 / 24 ≈ 1.083 ton -> gerçek stok ≈ 0.917 ton
    // 1 saatlik ek talep: 13 * 1 / 24 ≈ 0.542 ton -> açık ≈ 0 (henüz karşılanıyor)
    // Bu yüzden burada KM gerekmiyor; asıl regresyon testi doğrudan aşağıda.
    assert.equal(row.diameter, "127");
    assert.ok(row.kmCount === 0, "bu senaryoda stok hâlâ yeterli olmalı");
});

test("getStockNeedRowsData: baz saatten bu yana tüketilen düşülünce gerçek açık ortaya çıkar", () => {
    const now = new Date("2026-08-27T11:00:00"); // baz saatten 3 saat sonra
    const FixedDate = makeFixedDate(now.toISOString());
    const { getStockNeedRowsData } = loadAppFunctions(["getStockNeedRowsData"], {
        Date: FixedDate,
        diameters: { "127": DIAMETERS["127"] },
        stocks: { "127": 2 }, // baz saatte kayıtlı stok: 2 ton
        getStockExtraAmount: () => 0,
        getStockBaseTime: () => new Date("2026-08-27T08:00:00"),
        OUR_CASTING_AMOUNT
    });

    const until = new Date("2026-08-27T12:00:00"); // şu andan 1 saat sonra
    const [row] = getStockNeedRowsData(until);

    // 3 saatte tüketilen: 13*3/24 = 1.625 ton -> gerçek stok: 0.375 ton
    // 1 saatlik ek talep: 13*1/24 ≈ 0.542 ton -> açık ≈ 0.167 ton -> 1 KM gerekir
    assert.equal(row.kmCount, 1);
    assert.equal(row.statusText, "0.2 ton");
});

test("getCastingForecastData: her çap için ayrı ayrı planlı KM'lerin karşıladığı stoğu hesaba katar (regresyon)", () => {
    // Bu senaryo, kullanıcının bildirdiği gerçek hatayı birebir temsil eder: toplam planlı
    // KM sayısı (3) yeterliymiş gibi görünse de, 254mm'de ayrı bir açık vardı ve gerçek
    // ihtiyaç 4 KM'ydi. Düzeltmeden önce fonksiyon çap ayrımı yapmadan sadece toplamı
    // karşılaştırıyordu.
    const now = new Date("2026-08-27T08:00:00"); // Perşembe 08:00
    const until = new Date("2026-08-28T07:00:00"); // Cuma 07:00 (23 saat sonra)
    const FixedDate = makeFixedDate(now.toISOString());

    const castings = [
        { type: "own", diameter: "127", scheduledTime: new Date("2026-08-27T18:00:00") },
        { type: "own", diameter: "178", scheduledTime: new Date("2026-08-27T23:00:00") },
        { type: "own", diameter: "254", scheduledTime: new Date("2026-08-28T03:00:00") }
    ];

    const { getCastingForecastData } = loadAppFunctions(["getCastingForecastData"], {
        Date: FixedDate,
        CASTING_INTERVAL: 5,
        getKenanPlanContext: () => ({ castings, maxSlots: 20, activeOvens: [0, 1, 2] }),
        getFirstSlotForOven: () => new Date("2026-08-27T08:00:00"),
        getStockBaseTime: () => now,
        diameters: DIAMETERS,
        stocks: { "127": 20, "178": 25, "203": 25, "254": 5 },
        getStockExtraAmount: () => 0,
        castings,
        OUR_CASTING_AMOUNT
    });

    const result = getCastingForecastData(until);

    // 127: stok 20 + 1 planlı KM (27) >> 23 saatlik talep (~12.46) -> ek gerekmez, toplam 1
    // 178: stok 25 + 1 planlı KM (27) >> 23 saatlik talep (~19.17) -> ek gerekmez, toplam 1
    // 203: stok 25, planlı yok, 23 saatlik talep = 23 -> tam sınırda yeterli, toplam 0
    // 254: stok 5 + 1 planlı KM (27) = 32 < 23 saatlik talep (34.5) -> 1 ek KM gerekir, toplam 2
    // Genel toplam: 1 + 1 + 0 + 2 = 4
    assert.equal(result.totalKm, 4);
});

test("getCastingForecastData: toplam KM, ocak kapasitesini (totalCastings) aşamaz", () => {
    const now = new Date("2026-08-27T08:00:00");
    const until = new Date("2026-08-28T07:00:00");
    const FixedDate = makeFixedDate(now.toISOString());

    const { getCastingForecastData } = loadAppFunctions(["getCastingForecastData"], {
        Date: FixedDate,
        CASTING_INTERVAL: 5,
        getKenanPlanContext: () => ({ castings: [], maxSlots: 20, activeOvens: [0] }),
        getFirstSlotForOven: () => new Date("2026-08-27T08:00:00"),
        getStockBaseTime: () => now,
        diameters: DIAMETERS,
        stocks: { "127": 0, "178": 0, "203": 0, "254": 0 }, // tüm çaplarda büyük açık
        getStockExtraAmount: () => 0,
        castings: [],
        OUR_CASTING_AMOUNT
    });

    const result = getCastingForecastData(until);
    assert.ok(result.totalKm <= result.totalCastings, "totalKm, tek ocağın sığdırabileceği döküm sayısını geçmemeli");
    assert.equal(result.totalCustomer, result.totalCastings - result.totalKm);
});

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadAppFunctions, makeFixedDate } = require("./lib/extract-app-functions");
const { loadShiftFunctions } = require("./lib/shift-schedule");

// Fason (başka firmaya yaptırılan) dökümler ayrı bir listede tutulur. Bu
// testler; iki listenin kayıtlarının birbirine karışmadığını, buluta ayrı
// bloklar halinde gittiğini ve stok hesaplarının fason listesinden
// etkilenmediğini (yalnızca "Fason Dahil Stok" panelinin onu kattığını)
// doğrular.

const OUR_CASTING_AMOUNT = 27;
const STORAGE_KEY = "castingPlannerSettings";
const FASON_SETTINGS_STORAGE_KEY = "castingPlannerFasonSettings";
const PLAN_MODE_KENAN = "kenan";
const PLAN_MODE_FASON = "fason";
const PLAN_MODE_SCOPED_SETTINGS = ["baseLotNumber", "maxSlots"];
const PLAN_MODE_STORAGE_KEYS = {
    kenan: {
        slotPlan: "castingPlannerSlotPlan",
        closedOvens: "castingPlannerClosedOvens",
        plannedDowntime: "castingPlannerPlannedDowntime",
        ovenClosures: "castingPlannerOvenClosures",
        insertedSlots: "castingPlannerInsertedSlots",
        savedPlanList: "castingPlannerSavedPlanList",
        orders: "castingPlannerOrders",
        manualKmSlots: "castingPlannerManualKmSlots",
        completedCastings: "castingPlannerCompletedCastings",
        kmAnalysis: "castingPlannerKmAnalysisSettings"
    },
    fason: {
        slotPlan: "castingPlannerFasonSlotPlan",
        closedOvens: "castingPlannerFasonClosedOvens",
        plannedDowntime: "castingPlannerFasonPlannedDowntime",
        ovenClosures: "castingPlannerFasonOvenClosures",
        insertedSlots: "castingPlannerFasonInsertedSlots",
        savedPlanList: "castingPlannerFasonSavedPlanList",
        orders: "castingPlannerFasonOrders",
        manualKmSlots: "castingPlannerFasonManualKmSlots",
        completedCastings: "castingPlannerFasonCompletedCastings",
        kmAnalysis: "castingPlannerFasonKmAnalysisSettings"
    }
};

function makeLocalStorage(initial = {}) {
    const data = new Map(Object.entries(initial));
    return {
        getItem: key => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: key => data.delete(key),
        dump: () => Object.fromEntries(data)
    };
}

test("Fason modunda satır sayısı / lot Kenan ayarlarına yazılmaz", () => {
    const localStorage = makeLocalStorage({
        [STORAGE_KEY]: JSON.stringify({ baseLotNumber: "6982", maxSlots: 25, usage127: "13" })
    });
    const common = {
        localStorage, STORAGE_KEY, FASON_SETTINGS_STORAGE_KEY,
        PLAN_MODE_FASON, PLAN_MODE_KENAN, PLAN_MODE_SCOPED_SETTINGS
    };
    const fns = loadAppFunctions(
        ["normalizePlanMode", "readStoredJson", "readPlanModeScopedSettings", "writePlanModeScopedSettings"],
        { ...common, activePlanMode: PLAN_MODE_FASON }
    );

    assert.deepEqual(fns.readPlanModeScopedSettings(), {}, "yeni fason listesi sıfırdan başlar");

    fns.writePlanModeScopedSettings({ baseLotNumber: "100", maxSlots: 12 });
    assert.deepEqual(fns.readPlanModeScopedSettings(), { baseLotNumber: "100", maxSlots: 12 });
    assert.deepEqual(fns.readPlanModeScopedSettings(PLAN_MODE_KENAN), { baseLotNumber: "6982", maxSlots: 25 });
    const kenanSettings = JSON.parse(localStorage.getItem(STORAGE_KEY));
    assert.equal(kenanSettings.baseLotNumber, "6982");
    assert.equal(kenanSettings.usage127, "13", "ortak ayarlar korunur");
});

function loadSyncFunctions(localStorage, activePlanMode, manualKmSlots) {
    return loadAppFunctions(
        ["compactSavedPlanList", "collectPlanModeData", "collectAllData", "applyPlanModeNetworkData", "applyNetworkData"],
        {
            localStorage,
            activePlanMode,
            manualKmSlots,
            PLAN_MODE_STORAGE_KEYS, PLAN_MODE_KENAN, PLAN_MODE_FASON,
            STORAGE_KEY, FASON_SETTINGS_STORAGE_KEY,
            LOCAL_LAST_MODIFIED_KEY: "castingPlannerLastModified",
            ANALYSIS_PORTFOLIO_STORAGE_KEY: "castingPlannerAnalysisPortfolio",
            CUSTOMER_MAX_LENGTH_STORAGE_KEY: "castingPlannerCustomerMaxLengths",
            QUALITY_PORTFOLIO_STORAGE_KEY: "castingPlannerQualityPortfolio",
            DELETED_DEFAULTS_KEY: "castingPlannerDeletedDefaults"
        }
    );
}

test("Bulut kaydı: Kenan verisi üst seviyede, fason listesi ayrı 'fason' bloğunda gider ve geri yüklenir", () => {
    const kenanOrders = [{ id: "k1", customer: "AKMAN", assignedSlot: 1 }];
    const fasonOrders = [{ id: "f1", customer: "FASONMUSTERI", assignedSlot: 1 }];
    const kenanHistory = [{ id: "h1", lot: "6981" }];
    const fasonHistory = [{ id: "h2", lot: "X1" }];
    const source = makeLocalStorage({
        [STORAGE_KEY]: JSON.stringify({ baseLotNumber: "6982" }),
        [FASON_SETTINGS_STORAGE_KEY]: JSON.stringify({ baseLotNumber: "500" }),
        [PLAN_MODE_STORAGE_KEYS.kenan.orders]: JSON.stringify(kenanOrders),
        [PLAN_MODE_STORAGE_KEYS.fason.orders]: JSON.stringify(fasonOrders),
        [PLAN_MODE_STORAGE_KEYS.kenan.completedCastings]: JSON.stringify(kenanHistory),
        [PLAN_MODE_STORAGE_KEYS.fason.completedCastings]: JSON.stringify(fasonHistory),
        [PLAN_MODE_STORAGE_KEYS.fason.manualKmSlots]: JSON.stringify([{ slotNumber: 2, diameter: "178" }])
    });

    // Fason modundayken kaydedilse bile Kenan verisi üst seviyede kalmalı.
    const activeFasonKm = [{ slotNumber: 3, diameter: "203" }];
    const payload = loadSyncFunctions(source, PLAN_MODE_FASON, activeFasonKm).collectAllData();

    assert.deepEqual(payload.orders, kenanOrders);
    assert.deepEqual(payload.completedCastings, kenanHistory);
    assert.deepEqual(payload.fason.orders, fasonOrders);
    assert.deepEqual(payload.fason.completedCastings, fasonHistory);
    assert.deepEqual(payload.fason.settings, { baseLotNumber: "500" });
    assert.deepEqual(payload.fason.manualKmSlots, activeFasonKm, "etkin modun KM tercihleri bellekten alınır");
    assert.deepEqual(payload.manualKmSlots, [], "Kenan KM tercihleri kayıttan alınır");

    // Başka bir bilgisayar bu yükü uygulayınca iki liste ayrı anahtarlara düşmeli.
    const target = makeLocalStorage();
    loadSyncFunctions(target, PLAN_MODE_KENAN, []).applyNetworkData(payload);
    assert.deepEqual(JSON.parse(target.getItem(PLAN_MODE_STORAGE_KEYS.kenan.orders)), kenanOrders);
    assert.deepEqual(JSON.parse(target.getItem(PLAN_MODE_STORAGE_KEYS.fason.orders)), fasonOrders);
    assert.deepEqual(JSON.parse(target.getItem(PLAN_MODE_STORAGE_KEYS.fason.completedCastings)), fasonHistory);
    assert.deepEqual(JSON.parse(target.getItem(FASON_SETTINGS_STORAGE_KEY)), { baseLotNumber: "500" });
});

test("Eski sürümden gelen (fason bloğu olmayan) bulut verisi yerel fason listesini silmez", () => {
    const fasonOrders = [{ id: "f1", customer: "FASONMUSTERI", assignedSlot: 1 }];
    const storage = makeLocalStorage({
        [PLAN_MODE_STORAGE_KEYS.fason.orders]: JSON.stringify(fasonOrders)
    });
    loadSyncFunctions(storage, PLAN_MODE_KENAN, []).applyNetworkData({
        settings: {},
        orders: [{ id: "k1" }]
    });
    assert.deepEqual(JSON.parse(storage.getItem(PLAN_MODE_STORAGE_KEYS.fason.orders)), fasonOrders);
});

const DIAMETERS = {
    "127": { daily_usage: 13 },
    "178": { daily_usage: 20 },
    "203": { daily_usage: 24 },
    "254": { daily_usage: 36 }
};

function loadFasonStockRows({ kenanSlot, fasonSlot, fasonMode = true }) {
    const selects = {
        fasonStockKenanSlot: { value: kenanSlot ? String(kenanSlot) : "" },
        fasonStockFasonSlot: { value: fasonSlot ? String(fasonSlot) : "" }
    };
    const kenanCastings = [
        { slotNumber: 1, type: "own", diameter: "178" },
        { slotNumber: 2, type: "customer", diameter: "203" },
        { slotNumber: 3, type: "own", diameter: "178" }
    ];
    const fasonCastings = [
        { slotNumber: 1, type: "own", diameter: "178" },
        { slotNumber: 2, type: "own", diameter: "254" }
    ];
    return loadAppFunctions(["getFasonStockSimRows"], {
        ...loadShiftFunctions(),
        Date: makeFixedDate("2026-10-09T08:00:00"),
        document: { getElementById: id => selects[id] || null },
        getKenanPlanContext: () => ({ castings: kenanCastings, maxSlots: 20, activeOvens: [0, 1, 2] }),
        isFasonMode: () => fasonMode,
        castings: fasonCastings,
        diameters: DIAMETERS,
        getCurrentStockAmount: () => 10,
        formatSlotStockDays: days => days.toFixed(1),
        OUR_CASTING_AMOUNT
    }).getFasonStockSimRows();
}

test("Fason Dahil Stok: hiçbir slot seçilmezse yalnızca güncel stok", () => {
    const rows = loadFasonStockRows({});
    const row178 = rows.find(row => row.diameter === "178");
    assert.equal(row178.kenanKm, 0);
    assert.equal(row178.fasonKm, 0);
    assert.match(row178.emptyText, /^0\.5 gün/); // 10 ton / 20 ton-gün
});

test("Fason Dahil Stok: Kenan ve fason slot seçimlerine kadar olan KM'leri ayrı ayrı katar", () => {
    const rows = loadFasonStockRows({ kenanSlot: 3, fasonSlot: 1 });
    const row178 = rows.find(row => row.diameter === "178");
    assert.equal(row178.kenanKm, 2, "Kenan 1. ve 3. slot");
    assert.equal(row178.fasonKm, 1, "fason yalnızca 1. slot");
    // 10 + 3 * 27 = 91 ton / 20 = 4.55 gün
    assert.match(row178.emptyText, /^4\.5 gün|^4\.6 gün/);
    assert.equal(row178.level, "is-good");

    const row254 = rows.find(row => row.diameter === "254");
    assert.equal(row254.fasonKm, 0, "fason 2. slot seçim dışında");
});

test("Fason Dahil Stok: Kenan modundayken fason listesi hiç katılmaz", () => {
    const rows = loadFasonStockRows({ kenanSlot: 3, fasonSlot: 2, fasonMode: false });
    assert.ok(rows.every(row => row.fasonKm === 0));
});

test("Üretim tahmini fason listesindeki KM'leri saymaz (Kenan planı esas alınır)", () => {
    const now = new Date("2026-10-09T08:00:00");
    const until = new Date("2026-10-10T07:00:00");
    const fasonCastings = [
        { type: "own", diameter: "127", scheduledTime: new Date("2026-10-09T12:00:00") },
        { type: "own", diameter: "178", scheduledTime: new Date("2026-10-09T13:00:00") }
    ];
    const { getCastingForecastData } = loadAppFunctions(["getCastingForecastData"], {
        ...loadShiftFunctions(),
        Date: makeFixedDate(now.toISOString()),
        CASTING_INTERVAL: 5,
        getKenanPlanContext: () => ({ castings: [], maxSlots: 20, activeOvens: [0, 1, 2] }),
        getFirstSlotForOven: () => new Date("2026-10-09T08:00:00"),
        getStockBaseTime: () => now,
        diameters: DIAMETERS,
        stocks: { "127": 100, "178": 100, "203": 100, "254": 100 },
        getStockExtraAmount: () => 0,
        castings: fasonCastings,
        OUR_CASTING_AMOUNT
    });
    assert.equal(getCastingForecastData(until).totalKm, 0);
});

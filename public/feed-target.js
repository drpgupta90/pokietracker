/* Pokie Tracker — recommended daily feed volume (ml/kg/day)
 *
 * PRETERM (GA at birth < 37 wk), until 40+0 wk PMA:
 *   Goal enteral volume 150–160 mL/kg/day.
 *   Source: Brune KD, Donn SM. Enteral Feeding of the Preterm Infant.
 *   NeoReviews (AAP) 2018;19(11):e645–e653 — "How to give enteral feedings".
 *   The paper gives no age-based advancement schedule (advancement is
 *   tolerance-driven), so only the goal band is shown, never a daily ramp.
 *
 * TERM (and ex-preterm from 40 wk PMA):
 *   150 mL/kg/day — the standard term-infant daily requirement, capped at
 *   ~32 oz (≈946 mL)/day. No numeric target on days 0–3 of life (feed on cue).
 *
 * Target hidden after 6 months (corrected age for preterm), when solids begin.
 * Weight: latest logged weight on/before the card's day; during the first
 * 21 days, if that is below birth weight (a weight logged on day 0–3),
 * birth weight is used instead.
 *
 * Tracking aid only — not a prescription.
 */
(function (root) {
  const DAY = 86400000;
  const OZ_ML = 29.5735;

  const CFG = {
    preterm: { lo: 150, hi: 160, untilPmaWk: 40, source: "NeoReviews 2018 (AAP)" },
    term: {
      mlkgPerDay: 150,
      maxOzPerDay: 32,
      noTargetBeforeDay: 4,
      source: "term requirement",
    },
    hideAfterDays: 182,        // ~6 months (corrected for preterm)
    birthWeightDays: 3,        // a weight logged on day 0–3 counts as birth weight
    useBirthWeightUntilDay: 21,
    defaultIntervalMins: 180,
  };
  const TERM_MLKG = CFG.term.mlkgPerDay;            // 150
  const TERM_MAX_ML = CFG.term.maxOzPerDay * OZ_ML; // ≈946

  // "YYYY-MM-DD" → local midnight (avoids the UTC shift of new Date("YYYY-MM-DD"))
  function parseDob(s) {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
    return isNaN(d) ? null : d;
  }
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const round5 = (v) => Math.round(v / 5) * 5;
  const roundFeed = (v) => (v < 40 ? Math.round(v) : round5(v)); // small preemie feeds need 1 ml precision

  function pickWeight(weights, dob, dayStart) {
    const dayEnd = dayStart.getTime() + DAY;
    const ws = (weights || [])
      .filter((w) => w && w.kg > 0 && w.t instanceof Date && !isNaN(w.t))
      .sort((a, b) => a.t - b.t);
    const upto = ws.filter((w) => w.t.getTime() < dayEnd);
    if (!upto.length) return null;
    const latest = upto[upto.length - 1];
    const dol = Math.floor((dayStart - dob) / DAY);
    const bw = ws.find((w) => (w.t - dob) / DAY < CFG.birthWeightDays + 1 && w.t >= dob);
    if (bw && dol <= CFG.useBirthWeightUntilDay && latest.kg < bw.kg) {
      return { kg: bw.kg, t: bw.t, fromBirth: true };
    }
    return { kg: latest.kg, t: latest.t, fromBirth: false };
  }

  /**
   * compute({ dob, gaWeeks, gaDays, day, weights, intervalMins, measuredMl, bfNoVol, isToday })
   *   dob: "YYYY-MM-DD" | Date;  day: Date (any time on the card's day)
   *   weights: [{kg, t:Date}]
   */
  function compute(o) {
    const dob = o.dob instanceof Date ? o.dob : parseDob(o.dob);
    if (!dob) return { status: "needDetails" };
    const gaW = o.gaWeeks != null ? +o.gaWeeks : 40;
    const gaD = o.gaDays != null ? +o.gaDays : 0;
    const dayStart = startOfDay(o.day);
    const dol = Math.floor((dayStart - dob) / DAY);
    if (dol < 0) return { status: "beforeBirth" };

    const preterm = gaW < 37;
    const pma = gaW + gaD / 7 + dol / 7;
    const corrDays = preterm ? dol - (280 - (gaW * 7 + gaD)) : dol;
    if (corrDays > CFG.hideAfterDays) return { status: "solids" };

    const usePreterm = preterm && pma < CFG.preterm.untilPmaWk;
    if (!usePreterm && !preterm && dol < CFG.term.noTargetBeforeDay) {
      return { status: "earlyDays", dayOfLife: dol };
    }

    const w = pickWeight(o.weights, dob, dayStart);
    if (!w) return { status: "needWeight" };

    let mlkgLo, mlkgHi, dailyLo, dailyHi, capped = false, source;
    if (usePreterm) {
      mlkgLo = CFG.preterm.lo; mlkgHi = CFG.preterm.hi; source = CFG.preterm.source;
      dailyLo = mlkgLo * w.kg; dailyHi = mlkgHi * w.kg;
    } else {
      mlkgLo = mlkgHi = TERM_MLKG; source = CFG.term.source;
      dailyLo = dailyHi = TERM_MLKG * w.kg;
      if (dailyHi > TERM_MAX_ML) { dailyLo = dailyHi = TERM_MAX_ML; capped = true; }
    }

    const interval = o.intervalMins > 0 ? o.intervalMins : CFG.defaultIntervalMins;
    const feedsPerDay = 1440 / interval;
    const measured = Math.max(0, +o.measuredMl || 0);

    return {
      status: "ok",
      standard: usePreterm ? "preterm" : "term",
      source,
      dayOfLife: dol,
      pma: +pma.toFixed(1),
      weightKg: w.kg,
      weightFromBirth: w.fromBirth,
      weightAgeDays: Math.max(0, Math.floor((dayStart.getTime() + DAY - w.t.getTime()) / DAY)),
      mlkgLo: Math.round(mlkgLo),
      mlkgHi: Math.round(mlkgHi),
      dailyLo: round5(dailyLo),
      dailyHi: round5(dailyHi),
      capped,
      intervalMins: interval,
      feedsPerDay: +feedsPerDay.toFixed(1),
      perFeedLo: roundFeed(dailyLo / feedsPerDay),
      perFeedHi: roundFeed(dailyHi / feedsPerDay),
      measuredMl: measured,
      intakeMlkg: Math.round(measured / w.kg),
      unmeasuredBf: +o.bfNoVol || 0,
      isToday: !!o.isToday,
    };
  }

  // One compact block for the hero day card. Neutral styling — no red/green verdicts.
  function renderLine(r) {
    if (!r) return "";
    const wrap = (inner) => `<div class="ftarget">${inner}</div>`;
    switch (r.status) {
      case "needDetails": return wrap(`Add birth date in settings to see the recommended feed.`);
      case "needWeight": return wrap(`Log a weight to see the recommended feed.`);
      case "earlyDays": return wrap(`First days: feed on cue. Weight-based target starts on day ${CFG.term.noTargetBeforeDay}.`);
      case "solids":
      case "beforeBirth":
        return "";
    }
    const band = r.mlkgLo === r.mlkgHi ? `≈${r.mlkgLo}` : `${r.mlkgLo}–${r.mlkgHi}`;
    const daily = r.dailyLo === r.dailyHi ? `${r.dailyLo}` : `${r.dailyLo}–${r.dailyHi}`;
    const perFeed = r.perFeedLo === r.perFeedHi ? `${r.perFeedLo}` : `${r.perFeedLo}–${r.perFeedHi}`;
    const hrs = r.intervalMins % 60 ? (r.intervalMins / 60).toFixed(1) : r.intervalMins / 60;
    const pct = Math.min(100, Math.round((r.measuredMl / r.dailyLo) * 100));
    const wt = `${r.weightKg.toFixed(2)} kg${r.weightFromBirth ? " (birth wt)" : ""}`;
    const stale = r.weightAgeDays > 7 ? ` <span class="ftarget-warn">weight is ${r.weightAgeDays}d old</span>` : "";
    const bfNote = r.unmeasuredBf ? ` + ${r.unmeasuredBf} bf not measured` : "";

    return `<div class="ftarget">
      <div class="ftarget-top">
        <span>Recommended <b>${daily} ml/day</b></span>
        <span class="ftarget-src">${band} ml/kg/day · ${r.source}</span>
      </div>
      <div class="ftarget-bar"><i style="width:${pct}%"></i></div>
      <div class="ftarget-sub">
        ${r.isToday ? "So far" : "Measured"} ${r.measuredMl} ml = ${r.intakeMlkg} ml/kg/day${bfNote}
      </div>
      <div class="ftarget-sub">
        ≈${perFeed} ml per feed at ${hrs}h · at ${wt}${r.capped ? " · daily max reached" : ""}${stale}
      </div>
    </div>`;
  }

  const api = { compute, renderLine, CFG, TERM_MLKG, TERM_MAX_ML };
  root.FEED_TARGET = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

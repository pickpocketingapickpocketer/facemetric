/* FaceMetric — metric definitions, reference ranges, weights, scoring models.
 *
 * Every metric carries TWO selectable reference models:
 *   clinical  — ranges taken from anthropometric / orthodontic / facial-surgery
 *               literature conventions (Farkas anthropometry, Ricketts E-line,
 *               Legan & Burstone / Arnett convexity bands, Powell & Humphreys
 *               aesthetic triangle, photogrammetric profile studies).
 *   community — ranges as circulated in Looksmax/PSL "ideal ratio" guides.
 *               These are NOT scientifically validated; they are documented
 *               community preferences and are labeled as such in the UI.
 * evidence: 'clinical' | 'community' | 'mixed' | 'approx'
 *   'approx' additionally marks values that can only be estimated from 2-D
 *   photographs (e.g. anything depending on the Frankfort horizontal when the
 *   orbitale point is missing, or the hairline position).
 */
(function (root) {
  'use strict';

  // range helper: {male:[lo,hi], female:[lo,hi], neutral:[lo,hi]}
  function R(m, f, n) { return { male: m, female: f, neutral: n || avg(m, f) }; }
  function avg(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  function same(r) { return { male: r, female: r, neutral: r }; }

  const METRICS = {
    /* ------------------------- FRONT ------------------------- */
    thirdsDeviation: {
      label: 'Facial thirds balance', unit: '% dev', kind: 'deviation', photo: 'front',
      describe: 'How evenly the face divides into three vertical thirds (hairline→brow, brow→nose base, nose base→chin). Value is the mean deviation of each third from a perfect 33.3% share.',
      formulaText: 'mean(|share_i − 33.3%|) over the three thirds, shares measured vertically after roll correction',
      source: 'Neoclassical facial canons; standard in orthodontic facial evaluation.',
      evidence: 'clinical', approxFlags: ['hairline'],
      ranges: { clinical: same([0, 3.0]), community: same([0, 2.5]) }
    },
    lowerThirdRatio: {
      label: 'Upper-lip share of lower third', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Distance nose-base→lip line divided by nose-base→chin. The classical ideal is 1/3 (the mouth line sits one third of the way down the lower face).',
      formulaText: '(subnasale→stomion) ÷ (subnasale→menton), vertical distances',
      source: 'Classical 1:2 subnasale–stomion : stomion–menton convention (orthodontic facial analysis).',
      evidence: 'clinical',
      ranges: { clinical: same([0.30, 0.37]), community: same([0.30, 0.36]) }
    },
    chinHeightRatio: {
      label: 'Chin share of lower third', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Distance lip-line→chin divided by nose-base→chin; classical ideal is 2/3.',
      formulaText: '(stomion→menton) ÷ (subnasale→menton), vertical distances',
      source: 'Classical lower-third proportion (orthodontic facial analysis).',
      evidence: 'clinical',
      ranges: { clinical: same([0.63, 0.70]), community: same([0.64, 0.70]) }
    },
    fwhr: {
      label: 'Facial width-to-height ratio (fWHR)', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Bizygomatic width divided by the brow→upper-lip height. Higher values read as a wider, more compact midface.',
      formulaText: '(zygion↔zygion) ÷ (glabella→labiale superius vertical distance)',
      source: 'fWHR research literature (means ≈1.8–2.0); community guides prefer the top of that band.',
      evidence: 'mixed',
      ranges: { clinical: R([1.75, 2.05], [1.70, 2.00]), community: R([1.90, 2.06], [1.80, 2.00]) }
    },
    fifthsDeviation: {
      label: 'Facial fifths balance', unit: '% dev', kind: 'deviation', photo: 'front',
      describe: 'How evenly the face divides into five horizontal fifths at eye level (face edge→outer eye corner, eye widths, intercanthal span). Value is the mean deviation from a perfect 20% share.',
      formulaText: 'mean(|share_i − 20%|) over the five segments zygion→exo→endo→endo→exo→zygion',
      source: 'Neoclassical facial-fifths canon.',
      evidence: 'clinical', approxFlags: ['faceEdge'],
      ranges: { clinical: same([0, 2.5]), community: same([0, 2.2]) }
    },
    eyeSpacing: {
      label: 'Eye spacing ratio', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Intercanthal distance divided by the average eye width. The classical ideal is 1.0 — the gap between the eyes equals one eye width.',
      formulaText: '(endocanthion↔endocanthion) ÷ mean(eye width L, eye width R)',
      source: 'Neoclassical canon; Farkas anthropometry (ICD ≈ palpebral fissure length).',
      evidence: 'clinical',
      ranges: { clinical: same([0.90, 1.10]), community: same([0.92, 1.08]) }
    },
    esr: {
      label: 'Eye separation ratio (ESR)', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Interpupillary distance divided by bizygomatic face width. A community-favoured metric for how wide-set the eyes are relative to the face.',
      formulaText: '(pupil↔pupil) ÷ (zygion↔zygion)',
      source: 'Community (Looksmax) metric; clinical band derived from Farkas means (IPD≈63mm / bizygomatic≈137mm ≈ 0.46).',
      evidence: 'community',
      ranges: { clinical: same([0.42, 0.49]), community: same([0.44, 0.48]) }
    },
    canthalTilt: {
      label: 'Canthal tilt', unit: '°', kind: 'range', photo: 'front',
      describe: 'Angle of the line from inner to outer eye corner versus horizontal, averaged over both eyes. Positive = outer corner higher.',
      formulaText: 'mean of atan2(inner_y − outer_y, |outer_x − inner_x|) per eye, after roll correction',
      source: 'Clinical: mildly positive tilt (≈2–7°) is typical. Community guides favour 4–8.5° ("positive canthal tilt").',
      evidence: 'mixed',
      ranges: { clinical: R([2, 7], [3, 8]), community: R([4, 8.5], [5, 9]) }
    },
    eyeAspect: {
      label: 'Eye aspect ratio (height/width)', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Visible eye-opening height divided by eye width, averaged over both eyes. Lower values read as narrower, "deeper-set" eyes.',
      formulaText: 'mean( (lidtop→lidbot) ÷ (endo↔exo) ) per eye',
      source: 'Farkas palpebral fissure means (≈10mm/30mm ≈ 0.33). Community male guides favour narrower (≈0.24–0.33, "hunter eyes").',
      evidence: 'mixed',
      ranges: { clinical: R([0.28, 0.38], [0.29, 0.40]), community: R([0.24, 0.33], [0.28, 0.38]) }
    },
    midfaceRatio: {
      label: 'Midface ratio', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Vertical distance from pupil line to upper lip divided by interpupillary distance. A community-standard "compact midface" metric with ideal ≈1.0.',
      formulaText: '(mean pupil level → labiale superius vertical distance) ÷ (pupil↔pupil)',
      source: 'Community (Looksmax) metric; commonly cited ideal 0.93–1.05.',
      evidence: 'community',
      ranges: { clinical: same([0.90, 1.10]), community: same([0.93, 1.05]) }
    },
    noseIcd: {
      label: 'Nose width vs intercanthal distance', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Alar (nostril) width divided by intercanthal distance. Classical canon: the nose base is about as wide as the gap between the eyes.',
      formulaText: '(alare↔alare) ÷ (endocanthion↔endocanthion)',
      source: 'Neoclassical canon; Farkas anthropometry (varies notably across ancestry groups — treat as a convention, not a rule).',
      evidence: 'clinical',
      ranges: { clinical: same([0.90, 1.15]), community: same([0.85, 1.05]) }
    },
    mouthNose: {
      label: 'Mouth-to-nose width ratio', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Mouth width divided by nose width. Aesthetic conventions place the mouth ≈1.4–1.7× the alar width.',
      formulaText: '(cheilion↔cheilion) ÷ (alare↔alare)',
      source: 'Facial-proportion conventions in aesthetic surgery literature.',
      evidence: 'clinical',
      ranges: { clinical: same([1.40, 1.70]), community: same([1.45, 1.75]) }
    },
    jawZygRatio: {
      label: 'Jaw-to-cheekbone width ratio', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Bigonial (jaw) width divided by bizygomatic (cheekbone) width. Clinical anthropometry averages ≈0.70–0.80; community male guides prefer a much wider jaw (≈0.86–0.92). The two models disagree strongly here.',
      formulaText: '(gonion↔gonion) ÷ (zygion↔zygion)',
      source: 'Clinical: Farkas bigonial/bizygomatic means. Community: Looksmax ideal-ratio guides (85.5–92%).',
      evidence: 'mixed',
      ranges: { clinical: R([0.70, 0.80], [0.68, 0.78]), community: R([0.855, 0.92], [0.78, 0.88]) }
    },
    philtrumRatio: {
      label: 'Philtrum share of lower face', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Philtrum length (nose base → top of upper lip) divided by lower-face height. Community guides favour a short philtrum.',
      formulaText: '(subnasale→labiale superius) ÷ (subnasale→menton), vertical distances',
      source: 'Derived from Farkas means (philtrum ≈11–15mm, lower face ≈60–70mm); community preference for the short end.',
      evidence: 'mixed',
      ranges: { clinical: same([0.17, 0.24]), community: R([0.16, 0.215], [0.17, 0.225]) }
    },
    lipRatio: {
      label: 'Upper-to-lower lip fullness', unit: 'ratio', kind: 'range', photo: 'front',
      describe: 'Upper vermilion height divided by lower vermilion height. The commonly cited aesthetic ideal is ≈1:1.6 (ratio ≈0.62).',
      formulaText: '(labiale superius→stomion) ÷ (stomion→labiale inferius), vertical distances',
      source: 'Aesthetic-surgery lip-proportion convention (1:1.6).',
      evidence: 'clinical',
      ranges: { clinical: same([0.50, 0.80]), community: same([0.55, 0.85]) }
    },
    browEye: {
      label: 'Brow-to-eye height', unit: 'ratio', kind: 'range', photo: 'front', optional: true,
      describe: 'Vertical distance from eyebrow peak to pupil, divided by IPD, averaged over both sides. Lower values read as low-set brows.',
      formulaText: 'mean(pupil_y − browpeak_y) ÷ (pupil↔pupil)',
      source: 'Approximate photogrammetric convention; low weight. Community male guides favour low-set brows.',
      evidence: 'approx',
      ranges: { clinical: same([0.25, 0.42]), community: R([0.22, 0.36], [0.28, 0.44]) }
    },
    templeWidth: {
      label: 'Temple-to-cheekbone width', unit: 'ratio', kind: 'range', photo: 'front', optional: true,
      describe: 'Bitemporal width divided by bizygomatic width — upper-face taper.',
      formulaText: '(frontotemporale↔frontotemporale) ÷ (zygion↔zygion)',
      source: 'Derived from Farkas forehead/face width means; approximate.',
      evidence: 'approx',
      ranges: { clinical: same([0.78, 0.90]), community: same([0.80, 0.92]) }
    },

    /* ------------------------ PROFILE ------------------------ */
    pThirdsDeviation: {
      label: 'Profile facial thirds balance', unit: '% dev', kind: 'deviation', photo: 'profile',
      describe: 'Evenness of the three profile thirds (hairline→brow ridge, brow ridge→nose base, nose base→chin), measured vertically.',
      formulaText: 'mean(|share_i − 33.3%|), vertical shares on the Frankfort-corrected profile',
      source: 'Neoclassical thirds applied to the profile.',
      evidence: 'clinical', approxFlags: ['hairline'],
      ranges: { clinical: same([0, 3.5]), community: same([0, 3.0]) }
    },
    convexity: {
      label: 'Facial convexity angle (G–Sn–Pog)', unit: '°', kind: 'range', photo: 'profile',
      describe: 'Angle at subnasale between the glabella ray and the pogonion ray. ≈165–175° reads as a balanced profile; below = convex (chin recessed), above = concave.',
      formulaText: 'interior angle glabella–subnasale–pogonion',
      source: 'Arnett & Bergman soft-tissue bands; Legan & Burstone convexity norm (≈168°±4).',
      evidence: 'clinical',
      ranges: { clinical: same([165, 175]), community: same([166, 177]) }
    },
    nasofrontal: {
      label: 'Nasofrontal angle (G–N–Prn)', unit: '°', kind: 'range', photo: 'profile',
      describe: 'Angle at the nose root between the forehead ray and the nose-tip ray. Deeper-set nose roots give smaller angles.',
      formulaText: 'interior angle glabella–nasion–pronasale',
      source: 'Powell & Humphreys aesthetic ideal 115–130°.',
      evidence: 'clinical',
      ranges: { clinical: R([115, 130], [118, 132]), community: R([113, 128], [118, 132]) }
    },
    nasolabial: {
      label: 'Nasolabial angle', unit: '°', kind: 'range', photo: 'profile',
      describe: 'Angle at subnasale between the columella (nose underside) and the upper lip. Larger = more upturned nose.',
      formulaText: 'interior angle columella-point–subnasale–labiale superius (nose tip used if columella point not placed)',
      source: 'Photogrammetric norms ≈105° (M) / 109° (F); community male guides favour 90–105°.',
      evidence: 'mixed', approxFlags: ['columella'],
      ranges: { clinical: R([97, 113], [101, 117]), community: R([90, 106], [95, 112]) }
    },
    nasomental: {
      label: 'Nasomental angle', unit: '°', kind: 'range', photo: 'profile',
      describe: 'Angle between the nose-bridge line (N–Prn) and the nose-tip→chin line (Prn–Pog). Relates nose projection to chin position.',
      formulaText: 'angle between line nasion–pronasale and line pronasale–pogonion',
      source: 'Powell & Humphreys aesthetic ideal 120–132°.',
      evidence: 'clinical',
      ranges: { clinical: same([120, 132]), community: same([120, 132]) }
    },
    elineUpper: {
      label: 'Upper lip vs E-line', unit: '% LFH', kind: 'range', photo: 'profile',
      describe: 'Signed distance of the upper lip from the Ricketts E-line (nose tip → chin front), as a percentage of lower-face height. Negative = behind the line. Ricketts ideal: ≈4mm behind (≈−6% of lower-face height).',
      formulaText: 'signed distance(labiale superius, line pronasale–pogonion) ÷ (subnasale→menton) × 100',
      source: 'Ricketts E-line (upper lip ≈4mm behind, adult norms), normalized for photo scale.',
      evidence: 'clinical',
      ranges: { clinical: same([-9.0, -3.0]), community: same([-8.0, -2.0]) }
    },
    elineLower: {
      label: 'Lower lip vs E-line', unit: '% LFH', kind: 'range', photo: 'profile',
      describe: 'Signed distance of the lower lip from the E-line as % of lower-face height. Ricketts ideal: ≈2mm behind (≈−3%).',
      formulaText: 'signed distance(labiale inferius, line pronasale–pogonion) ÷ (subnasale→menton) × 100',
      source: 'Ricketts E-line (lower lip ≈2mm behind, adult norms), normalized for photo scale.',
      evidence: 'clinical',
      ranges: { clinical: same([-6.0, 0.0]), community: same([-5.5, 0.5]) }
    },
    mentolabial: {
      label: 'Mentolabial angle', unit: '°', kind: 'range', photo: 'profile',
      describe: 'Angle of the fold between lower lip and chin (Li–Sublabiale–Pog). Very small = deep crease; very large = flat chin transition.',
      formulaText: 'interior angle labiale inferius–sublabiale–pogonion',
      source: 'Photogrammetric profile norms (≈120°±12).',
      evidence: 'clinical',
      ranges: { clinical: same([108, 138]), community: R([107, 132], [110, 138]) }
    },
    gonial: {
      label: 'Gonial angle (photo estimate)', unit: '°', kind: 'range', photo: 'profile',
      describe: 'Jaw angle estimated as tragion–gonion–menton. NOTE: the true (cephalometric) gonial angle uses the ramus tangent; the tragion ray is a photographic approximation.',
      formulaText: 'interior angle tragion–gonion–menton',
      source: 'Cephalometric gonial norms ≈115–132°; community male ideal often quoted 115–130°.',
      evidence: 'mixed', approxFlags: ['ramus'],
      ranges: { clinical: same([115, 132]), community: R([113, 128], [118, 132]) }
    },
    mandibularPlane: {
      label: 'Mandibular plane angle (photo estimate)', unit: '°', kind: 'range', photo: 'profile', optional: true,
      describe: 'Angle between the jaw base line (gonion–menton) and the Frankfort horizontal (tragion–orbitale). Requires the optional under-eye (orbitale) point.',
      formulaText: 'angle between line gonion–menton and line tragion–orbitale',
      source: 'Cephalometric FMA norm ≈20–30° (soft-tissue photo estimate).',
      evidence: 'approx', approxFlags: ['frankfort'],
      ranges: { clinical: same([18, 30]), community: same([16, 28]) }
    },
    foreheadSlope: {
      label: 'Forehead inclination', unit: '°', kind: 'range', photo: 'profile',
      describe: 'Backwards lean of the forehead line (glabella→hairline) relative to true vertical. 0° = fully upright.',
      formulaText: 'angle of line glabella–trichion versus the vertical perpendicular to the Frankfort horizontal',
      source: 'Photogrammetric convention; treated as low-confidence from photos.',
      evidence: 'approx', approxFlags: ['hairline', 'frankfort'],
      ranges: { clinical: R([4, 18], [2, 15]), community: R([4, 16], [2, 14]) }
    },
    noseProjection: {
      label: 'Nasal projection (modified Goode)', unit: 'ratio', kind: 'range', photo: 'profile',
      describe: 'Perpendicular distance of the nose tip from the nasion–subnasale line, divided by nasal length (nasion→tip). Goode ideal ≈0.55–0.60.',
      formulaText: 'distance(pronasale, line nasion–subnasale) ÷ distance(nasion, pronasale)',
      source: 'Goode ratio (rhinoplasty planning), computed on soft-tissue points — an approximation of the alar-based original.',
      evidence: 'clinical', approxFlags: ['goodeApprox'],
      ranges: { clinical: same([0.52, 0.63]), community: same([0.52, 0.62]) }
    },
    chinProjection: {
      label: 'Chin projection (zero meridian)', unit: '% LFH', kind: 'range', photo: 'profile',
      describe: 'Horizontal position of the chin front relative to a true vertical dropped through the nasion (González-Ulloa zero meridian), as % of lower-face height. 0 = chin touches the line; negative = behind it.',
      formulaText: 'horizontal offset(pogonion − nasion, along Frankfort direction) ÷ (subnasale→menton) × 100',
      source: 'González-Ulloa zero-meridian convention; tolerance band a few mm behind the line.',
      evidence: 'clinical', approxFlags: ['frankfort'],
      ranges: { clinical: R([-7, 2], [-8, 1]), community: R([-5, 3], [-7, 1]) }
    },
    cervicomental: {
      label: 'Cervicomental angle', unit: '°', kind: 'range', photo: 'profile', optional: true,
      describe: 'Angle between the under-chin line and the neck line at the neck–chin junction. Requires the optional neck points.',
      formulaText: 'interior angle menton–cervical point–throat point',
      source: 'Aesthetic ideal ≈90–120° (youthful neck), facial plastic surgery convention.',
      evidence: 'clinical',
      ranges: { clinical: same([95, 120]), community: same([90, 115]) }
    }
  };

  /* Category composition: weighted metric ids. */
  const CATEGORIES = {
    eyes:       { label: 'Eye area',      members: { canthalTilt: 3, eyeSpacing: 2.5, eyeAspect: 2, esr: 2, browEye: 1 } },
    midface:    { label: 'Midface',       members: { midfaceRatio: 3, fwhr: 2, fifthsDeviation: 2, noseIcd: 1 } },
    nose:       { label: 'Nose',          members: { nasolabial: 2.5, nasofrontal: 2, noseProjection: 2, nasomental: 1.5, noseIcd: 1.5, mouthNose: 1 } },
    mouth:      { label: 'Lips & mouth',  members: { lipRatio: 2.5, mouthNose: 2, philtrumRatio: 2, elineUpper: 1.5, elineLower: 1.5 } },
    jaw:        { label: 'Jaw',           members: { jawZygRatio: 3, gonial: 2.5, mandibularPlane: 1, fwhr: 1 } },
    chin:       { label: 'Chin',          members: { chinProjection: 3, mentolabial: 2, chinHeightRatio: 2, cervicomental: 1 } },
    upperface:  { label: 'Upper face',    members: { thirdsDeviation: 2, foreheadSlope: 1.5, fwhr: 1, templeWidth: 1, browEye: 0.5 } },
    lowerthird: { label: 'Lower third',   members: { lowerThirdRatio: 2.5, chinHeightRatio: 2, philtrumRatio: 1.5, lipRatio: 1 } },
    proportion: { label: 'Proportions',   members: { thirdsDeviation: 3, fifthsDeviation: 3, lowerThirdRatio: 2, eyeSpacing: 1.5, mouthNose: 1.5, noseIcd: 1.5, jawZygRatio: 1.5 } }
  };

  /* Front / profile harmony = weighted blend of category scores (front) or
   * metric scores (profile). Overall = documented blend incl. symmetry. */
  const HARMONY = {
    frontCategories: { eyes: 0.24, midface: 0.20, jaw: 0.18, mouth: 0.12, nose: 0.12, proportion: 0.14 },
    profileMetrics: {
      convexity: 3, nasolabial: 2.5, gonial: 2.5, chinProjection: 2.5, pThirdsDeviation: 2,
      elineUpper: 1.5, elineLower: 1.5, nasofrontal: 1.5, nasomental: 1.5, mentolabial: 1.5,
      noseProjection: 1.5, foreheadSlope: 1, mandibularPlane: 1, cervicomental: 1
    },
    overall: { front: 0.40, profile: 0.35, symmetry: 0.25 }
  };

  /* Experimental PSL-style models. All map a 0–100 composite to the classic
   * community 1–8 scale via  psl = 1 + 7 × (composite/100)^2.5.
   * Calibration rationale: reference ranges are population-typical bands, so a
   * face with most metrics in-range scores a composite around 70–80 — which is
   * NORMAL, not elite. The 2.5 exponent anchors that at ≈4 (the community
   * "median normie"), puts ≈90 composites near 6, and leaves 7–8 essentially
   * unreachable from measurements alone, mirroring how the community treats
   * the top of the scale as vanishingly rare. */
  const PSL_MODELS = {
    harmony: {
      label: 'Harmony-first (community-style)',
      describe: 'Mirrors the common community claim that overall harmony outweighs individual features. Composite = 55% overall harmony + 15% eye area + 10% jaw + 10% symmetry + 10% profile.',
      weights: { overall: 0.55, eyes: 0.15, jaw: 0.10, symmetry: 0.10, profile: 0.10 }
    },
    dimorphicM: {
      label: 'Dimorphism-weighted (male-typical)',
      describe: 'Weights the geometry community guides treat as male-typical (jaw, chin, compact midface) more heavily. Composite = 25% jaw + 15% chin + 15% eye area + 10% midface + 15% profile + 10% symmetry + 10% overall.',
      weights: { jaw: 0.25, chin: 0.15, eyes: 0.15, midface: 0.10, profile: 0.15, symmetry: 0.10, overall: 0.10 }
    },
    dimorphicF: {
      label: 'Softness-weighted (female-typical)',
      describe: 'Weights eye area, midface and lips more heavily. Composite = 25% eye area + 20% midface + 15% lips & mouth + 15% symmetry + 15% overall + 10% profile.',
      weights: { eyes: 0.25, midface: 0.20, mouth: 0.15, symmetry: 0.15, overall: 0.15, profile: 0.10 }
    }
  };
  const PSL_EXPONENT = 2.5;
  const PSL_MIN = 1, PSL_SPAN = 7, PSL_MAX = 8;

  /* --------------------------- UNIFIED RATING -----------------------------
   * There is no official PSL formula. Forum guides consistently place the
   * population middle around 4–4.5/8 and reserve 6+ for rare faces, but they
   * disagree on converting PSL to a casual 1–10 scale. FaceMetric therefore
   * calculates ONE PSL result from the documented geometry curve above, adds
   * a tightly bounded soft-factor adjustment, and derives the optional 1–10
   * equivalent proportionally (PSL × 1.25). This keeps both displays on the
   * same curve: 4 PSL = 5/10, 6 PSL = 7.5/10, 8 PSL = 10/10.
   */
  const RATING = {
    maxPslAdjust: 1.0,         // all soft factors together can move PSL by at most ±1.0
    pslToTen: 1.25,
    tiers: [
      { min: 7,   label: 'Elite / model tier', note: 'near the practical ceiling; community raters award this very rarely' },
      { min: 6,   label: 'Chad / highly attractive', note: 'rare, strongly above-average facial aesthetics' },
      { min: 5,   label: 'Chadlite / attractive', note: 'clearly above the population middle' },
      { min: 4.5, label: 'High-tier normie', note: 'above average without entering the rare top tiers' },
      { min: 3.5, label: 'Mid-tier normie', note: 'the broad population-middle band used by most community guides' },
      { min: 3,   label: 'Low-tier normie', note: 'somewhat below the population middle' },
      { min: 2,   label: 'Below average', note: 'multiple measurable deviations from the selected references' },
      { min: 0,   label: 'Far below average', note: 'verify photo quality and landmark placement before trusting an extreme result' }
    ]
  };
  // Backwards-compatible name for older exports and integrations.
  const DECILE = RATING;

  /* Soft factors — the non-geometric traits community rating culture weights
   * heavily (coloring/contrast guides, softmaxxing threads). Self-graded on
   * labelled bands; grade 5 = population-typical, so leaving everything at
   * “typical” changes nothing. Weights sum to 1. */
  const SOFT_FACTORS = {
    coloring: {
      label: 'Coloring & contrast', weight: 0.30,
      describe: 'Contrast between hair, brows, eyes and skin, plus undertone. Community guides treat this as the single biggest non-bone factor: dark hair + light eyes + clear undertone “pops”; low contrast washes features out.',
      options: [
        { grade: 1, label: 'Washed out', desc: 'Hair, skin and eyes blend into one tone; sallow or uneven undertone.' },
        { grade: 3, label: 'Low contrast', desc: 'Features distinguishable but muted; undertone slightly off.' },
        { grade: 5, label: 'Typical', desc: 'Ordinary contrast and undertone — neither notable nor lacking.' },
        { grade: 7, label: 'Good contrast', desc: 'Hair clearly darker than skin, healthy undertone, features read clearly.' },
        { grade: 9, label: 'Striking', desc: 'High hair-to-skin contrast with light or vivid eyes; the combination is memorable on its own.' }
      ]
    },
    hair: {
      label: 'Hair (hairline, density, styling)', weight: 0.25,
      describe: 'Hairline position, density/thickness, and whether the current style fits the head and face shape. A strong hairline + well-chosen style is one of the most visible halos; recession or thinning is one of the most visible failos.',
      options: [
        { grade: 1, label: 'Significant loss', desc: 'Marked recession or visible thinning (Norwood 3+), or a style that fights the face.' },
        { grade: 3, label: 'Early recession / thin', desc: 'Slightly receded corners or fine low-density hair.' },
        { grade: 5, label: 'Typical', desc: 'Average density and a juvenile-to-mature hairline; unremarkable styling.' },
        { grade: 7, label: 'Good', desc: 'Dense hair, intact hairline, style suits the face.' },
        { grade: 9, label: 'Excellent', desc: 'Thick, healthy, well-styled hair with a low juvenile hairline — a genuine halo.' }
      ]
    },
    skin: {
      label: 'Skin quality', weight: 0.25,
      describe: 'Clarity, texture, tone evenness and collagen “bounce”. Clear even skin is repeatedly called the easiest and biggest appeal-maxx in community guides.',
      options: [
        { grade: 1, label: 'Problem skin', desc: 'Active acne, scarring or strongly uneven texture/tone.' },
        { grade: 3, label: 'Visible issues', desc: 'Frequent blemishes, enlarged pores, dullness or redness.' },
        { grade: 5, label: 'Typical', desc: 'Ordinary skin — occasional blemish, normal texture.' },
        { grade: 7, label: 'Clear', desc: 'Consistently clear and even-toned.' },
        { grade: 9, label: 'Exceptional', desc: 'Glass-clear, even, high-collagen skin that reads “healthy” instantly.' }
      ]
    },
    eyeExtras: {
      label: 'Eye-area extras (color, lashes, brows, under-eye)', weight: 0.20,
      describe: 'What the landmark geometry can’t measure around the eyes: iris color vividness, lash density, brow quality, and under-eye support/dark circles. “Eye color + lashes halo is insane” is a recurring community claim.',
      options: [
        { grade: 1, label: 'Notable failos', desc: 'Pronounced dark circles/hollowing, sparse lashes and brows.' },
        { grade: 3, label: 'Slightly weak', desc: 'Mild dark circles or thin brows/lashes.' },
        { grade: 5, label: 'Typical', desc: 'Unremarkable eye-area detail.' },
        { grade: 7, label: 'Good', desc: 'Full brows, dense lashes, fresh under-eyes.' },
        { grade: 9, label: 'Striking', desc: 'Vivid or light iris color with dark dense lashes/brows and perfect under-eye support.' }
      ]
    }
  };

  /* ----------------------------- FACE SHAPES ------------------------------
   * Prototype ratios in (face length / cheek width, jaw / cheek width,
   * forehead / cheek width) space, using trichion→menton, bizygomatic,
   * bigonial and bitemporal distances. Classification = nearest prototypes
   * with a soft-match percentage (faces are blends; the runner-up matters).
   * Haircut guidance follows standard barbering conventions: add height to
   * short faces, add width to long faces, soften square jaws, balance narrow
   * chins/foreheads. */
  const FACE_SHAPES = {
    oval: {
      label: 'Oval', proto: { lw: 1.45, jc: 0.78, fc: 0.84 },
      describe: 'Balanced length-to-width with cheekbones as the widest point and a gently tapered jaw — the “wears anything” reference shape.',
      haircuts: ['Almost any cut works — pick by hair type, not correction', 'Textured crop or French crop with low/mid fade', 'Classic side part / pompadour', 'Curtain hair or medium-length flow if density allows'],
      avoid: ['Heavy forward fringe that shortens the face', 'Extreme volume on top with shaved sides (can over-lengthen)']
    },
    oblong: {
      label: 'Oblong / rectangular', proto: { lw: 1.65, jc: 0.83, fc: 0.85 },
      describe: 'Noticeably longer than wide with fairly even widths from forehead to jaw.',
      haircuts: ['Keep sides fuller — scissor-cut sides rather than skin fades', 'French crop / fringe forward to visually shorten', 'Medium-length with side volume', 'Beard: fuller on the cheeks, shorter at the chin'],
      avoid: ['High volume on top (adds length)', 'Very tight or shaved sides', 'Long pointed chin beards']
    },
    round: {
      label: 'Round', proto: { lw: 1.28, jc: 0.83, fc: 0.82 },
      describe: 'Length and width nearly equal, soft angles, fuller cheeks.',
      haircuts: ['Add vertical height: quiff, pompadour, faux hawk, textured spikes', 'High fade or undercut to tighten the sides', 'Off-center or hard side part for asymmetry', 'Beard: longer at the chin to extend the face'],
      avoid: ['Bowl cuts and heavy straight fringes', 'Chin-length rounded styles', 'Full round beards that add cheek width']
    },
    square: {
      label: 'Square', proto: { lw: 1.32, jc: 0.92, fc: 0.87 },
      describe: 'Strong angular jaw nearly as wide as the cheekbones; forehead and jaw widths similar.',
      haircuts: ['Classic tight sides + structured top (crew cut, Ivy League)', 'Buzz cut — the jawline carries it', 'Textured crop; light stubble to accent the jaw', 'Longer textured top with natural sides also balances well'],
      avoid: ['Very boxy flat-tops that over-square the outline', 'Full wide beards that exaggerate jaw width']
    },
    heart: {
      label: 'Heart', proto: { lw: 1.45, jc: 0.70, fc: 0.92 },
      describe: 'Forehead is the widest zone, tapering through the cheeks to a narrower chin.',
      haircuts: ['Mid-length with side-swept fringe to soften the forehead', 'Curtain hair / textured flow', 'Medium fades — avoid exposing the full temple width', 'Beard: fuller at the jaw/chin to add lower-face width'],
      avoid: ['Slicked-back styles that fully expose the forehead', 'Very tight high fades that narrow the lower face further']
    },
    diamond: {
      label: 'Diamond', proto: { lw: 1.50, jc: 0.72, fc: 0.76 },
      describe: 'Cheekbones dominate; both forehead and jaw are comparatively narrow.',
      haircuts: ['Fringes and textured fronts to widen the forehead line', 'Fuller sides at temple level; avoid skin-fading the temples', 'Curtain hair works especially well', 'Beard or stubble to widen the jawline'],
      avoid: ['High-and-tight cuts that expose narrow temples', 'Extra height with tight sides (exaggerates the cheekbone diamond)']
    },
    triangle: {
      label: 'Triangle (pear)', proto: { lw: 1.40, jc: 0.96, fc: 0.78 },
      describe: 'Jaw wider than the forehead; the face broadens downward.',
      haircuts: ['Volume on top and at the temples (quiff, textured length up top)', 'Layered mid-length that adds upper width', 'Side-swept styles with fuller crown', 'Keep the beard short/tapered — the jaw already has width'],
      avoid: ['Tight crops that minimize the upper head', 'Wide full beards adding even more lower-face width']
    }
  };
  /* Distance scales per ratio dimension for the soft classifier. */
  const FACE_SHAPE_SCALES = { lw: 0.14, jc: 0.07, fc: 0.07 };

  const SOURCES = [
    { label: 'Farkas L. — Anthropometry of the Head and Face (reference means for ICD, IPD, face widths, philtrum, palpebral fissure)', kind: 'clinical' },
    { label: 'Ricketts R. — E-line lip position norms (upper ≈4mm / lower ≈2mm behind nose-tip→chin line)', kind: 'clinical' },
    { label: 'Powell N. & Humphreys B. — Proportions of the Aesthetic Face (nasofrontal 115–130°, nasomental 120–132°)', kind: 'clinical' },
    { label: 'Legan & Burstone; Arnett & Bergman — soft-tissue facial convexity bands (G–Sn–Pog ≈165–175°)', kind: 'clinical' },
    { label: 'Angular photogrammetric analyses of the soft-tissue profile (nasolabial ≈105° M / 109° F; mentolabial ≈120°±12)', kind: 'clinical', url: 'https://pubmed.ncbi.nlm.nih.gov/18263886/' },
    { label: 'González-Ulloa M. — zero-meridian chin projection convention', kind: 'clinical' },
    { label: 'Goode R. — nasal projection ratio (0.55–0.60)', kind: 'clinical' },
    { label: 'Looksmax.org — “Ideal facial ratios and proportions”, “Harmony calculator”, “Complete Guide to PSL ratings” threads (community ranges: canthal tilt 4–8.5°, ESR 0.44–0.48, fWHR 1.9–2.06, bigonial 85.5–92% of bizygomatic; classic PSL 1–8 scale with the median near 4 and 6+ rare)', kind: 'community', url: 'https://looksmax.org/threads/ideal-facial-ratios-and-proportions.57266/' },
    { label: 'Looksmax.org — “Complete Guide to PSL Ratings” (3.5–4.5 population-middle band; 5+ increasingly above average)', kind: 'community', url: 'https://looksmax.org/threads/forevershitskin-justmewbrahs-complete-guide-to-psl-ratings-looksmax-org-edition.957580/' },
    { label: 'Looksmax.org — PSL↔1–10 conversion discussion (documents competing ×1.25 and −2 conventions; FaceMetric uses the proportional mapping so both displays stay consistent)', kind: 'community', url: 'https://looksmax.org/threads/explaining-the-psl-rating-system.356506/' },
    { label: 'Komori et al. — controlled face-rating study: averageness and symmetry had positive but modest effects on attractiveness ratings', kind: 'clinical', url: 'https://pubmed.ncbi.nlm.nih.gov/19394585/' },
    { label: 'Moreno Uribe et al. — objective 3-D facial shape and asymmetry measures versus human attractiveness ratings (313 adults)', kind: 'clinical', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5630144/' },
    { label: 'Looksmax.org — coloring & contrast guides (“Coloring Guide (Revamped)”, “The Coloring Bible”, “Complete Guide to Facial Contrast”): hair darkest, skin brightest, undertone quality; basis of the soft-factor bands', kind: 'community', url: 'https://looksmax.org/threads/coloring-guide-understanding-ideal-coloring-ways-to-improve-coloring-revamped.753433/' },
    { label: 'Barbering face-shape conventions (Man of Many, FashionBeans, salon guides): length/width + jaw/forehead ratios → oval, oblong, round, square, heart, diamond, triangle; haircut balancing rules', kind: 'mixed', url: 'https://manofmany.com/style/hairstyles-grooming/choose-hairstyle-face-shape' },
    { label: 'Qoves Studio — facial convexity angle measurement description', kind: 'mixed', url: 'https://www.qoves.com/insights/measurements/facial-convexity-angle' }
  ];

  const API = { METRICS, CATEGORIES, HARMONY, PSL_MODELS, PSL_EXPONENT, PSL_MIN, PSL_SPAN, PSL_MAX, RATING, DECILE, SOFT_FACTORS, FACE_SHAPES, FACE_SHAPE_SCALES, SOURCES };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.FM_REFS = API;
})(typeof window !== 'undefined' ? window : globalThis);

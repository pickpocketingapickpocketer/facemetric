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
      source: 'Neoclassical facial canons; standard in orthodontic facial evaluation. NOTE: community guides do NOT want perfectly even thirds — they quote ≈33% upper / 30% middle / 35–36% lower, which is itself ≈1.7 points of "deviation". The community band is therefore centred on that shape, not on zero.',
      evidence: 'clinical', approxFlags: ['hairline'],
      ranges: { clinical: same([0, 2.2]), community: same([0.8, 2.6]) }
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
      source: 'fWHR research literature (means ≈1.8–2.0); community guides quote an ideal ≈1.88 with 1.8–2.1 still harmonious.',
      evidence: 'mixed',
      ranges: { clinical: R([1.75, 2.05], [1.70, 2.00]), community: R([1.85, 2.05], [1.78, 1.98]) }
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
      source: 'Community (Looksmax) metric; ideal-ratio threads quote 0.443–0.473. Clinical band derived from Farkas means (IPD≈63mm / bizygomatic≈137mm ≈ 0.46).',
      evidence: 'community',
      ranges: { clinical: same([0.42, 0.49]), community: same([0.443, 0.473]) }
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
      source: 'Facial-proportion conventions in aesthetic surgery literature; community ideal-ratio threads quote 1.50–1.62 (ideal ≈1.59).',
      evidence: 'clinical',
      ranges: { clinical: same([1.40, 1.70]), community: same([1.50, 1.62]) }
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
      source: 'Cephalometric gonial norms ≈115–132°; community male ideal clusters on ≈115–125° (harmony threads quote 121°), and an open/steep angle is treated as a far bigger failo than a sharp one.',
      evidence: 'mixed', approxFlags: ['ramus'],
      ranges: { clinical: same([115, 132]), community: R([113, 125], [116, 130]) }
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
    nasofacial: {
      label: 'Nasofacial angle', unit: '°', kind: 'range', photo: 'profile',
      describe: 'Angle between the facial plane (brow ridge→chin front) and the nasal dorsum (nose root→tip). The standard photogrammetric reading of how far the nose projects from the face.',
      formulaText: 'angle between line(glabella, pogonion) and line(nasion, pronasale)',
      source: 'Standard facial-analysis angle (Powell & Humphreys aesthetic triangle; rhinoplasty planning), normal ≈30–40°, male ideal toward the lower half.',
      evidence: 'clinical',
      ranges: { clinical: R([30, 38], [31, 40]), community: R([30, 35], [31, 37]) }
      /* This replaced a "modified Goode ratio" that measured the tip's offset
       * from the nasion→subnasale line. Goode's own ratio is measured from the
       * ALAR CREASE, which sits well behind subnasale, so substituting
       * subnasale rakes the reference line forward and under-reports
       * projection by roughly 0.14 — about three population SD, on every face
       * measured. It made ordinary noses read as severely under-projected and
       * was one of the largest single sources of error in the rating. The
       * nasofacial angle measures the same thing from four points that are all
       * unambiguous extremes of the outline, with published norms that match
       * how it is actually computed. */
    },
    chinProjection: {
      label: 'Chin projection (zero meridian)', unit: '% LFH', kind: 'range', photo: 'profile',
      describe: 'Horizontal position of the chin front relative to a true vertical dropped through the nasion (González-Ulloa zero meridian), as % of lower-face height. 0 = chin touches the line; negative = behind it.',
      formulaText: 'horizontal offset(pogonion − nasion, along Frankfort direction) ÷ (subnasale→menton) × 100',
      source: 'González-Ulloa zero-meridian convention; tolerance band a few mm behind the line. Community guides ("chinpill") treat a recessed chin as one of the heaviest side-profile failos and want the chin on or slightly ahead of the meridian.',
      evidence: 'clinical', approxFlags: ['frankfort'],
      ranges: { clinical: R([-7, 2], [-8, 1]), community: R([-4, 3], [-6, 1]) }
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
    nose:       { label: 'Nose',          members: { nasolabial: 2.5, nasofrontal: 2, nasofacial: 2, nasomental: 1.5, noseIcd: 1.5, mouthNose: 1 } },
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
      nasofacial: 1.5, foreheadSlope: 1, mandibularPlane: 1, cervicomental: 1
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
   * calculates ONE result — the position of the measurements in the population
   * (z) — and states it on both scales from that same z.
   *
   * 2026-07-25 fix (user: "3.6 PSL but 5.6/10 — you can't be an LTN and a
   * 5.6"). The 1–10 figure used to be the forum's `PSL + 2` shorthand, which is
   * NOT a rank-preserving conversion: it silently moves the median face from
   * PSL 4 (50th percentile, by definition) to 6/10, a number every reader
   * understands as "above average". So a below-median face was reported as
   * below-median on one scale and above-average on the other, on the same card.
   * The +2 shorthand exists because casual raters are generous, not because it
   * maps rarity — and this tool's entire claim is rarity.
   *
   * The 1–10 scale is now anchored on its own terms, on the same distribution:
   *
   *        ten = tenAtMedian + tenPerSd × z        (z = PSL − pslAtMedian)
   *
   * 5.0/10 IS the median face, so "5/10 = average" holds the way readers
   * already expect. tenPerSd = 1.25 spends the scale over the range two photos
   * can support: 6.25/10 = 84th percentile, 7.5/10 = 97.7th, 8.75/10 = 99.9th,
   * and 10/10 sits at z = +4 (~1 in 30,000) rather than being handed out. The
   * bottom anchors symmetrically: 3.75/10 = 16th percentile, 1.25/10 = z −3.
   * Because both scales are affine in the same z, the tier label and the /10
   * can no longer disagree: every tier boundary has a fixed /10 boundary
   * (LTN 3.75–5.0, MTN 5.0–6.25, HTN 6.25–7.5, chadlite 7.5+).
   */
  /* Tier bands as the community actually uses them. The previous version of
   * this table put "High-tier normie" at 4.5, a full tier below the forum
   * convention (LTN 3.5–4.5, MTN 4.5–5.5, HTN 5.5–6.5, Chadlite 6.5–7.5) —
   * which, combined with the old compressed curve, is why almost every face
   * came back labelled "high-tier normie". */
  const RATING = {
    maxPslAdjust: 1.0,         // all soft factors together can move PSL by at most ±1.0
    tenAtMedian: 5.0,          // the median face (PSL 4, 50th percentile) reads 5.0/10
    tenPerSd: 1.25,            // +1 SD (= +1 PSL) = +1.25 on the 1–10 scale
    pslToTen: 1.25,            // legacy alias of tenPerSd, kept for old exports
    legacyPslToNormie: 2,      // the rejected `PSL + 2` shorthand — see the note above
    /* Community tier bands. These follow the forum convention of one tier per
     * PSL point with the normie range split into low/mid/high, NOT a private
     * scale: LTN 3–4, MTN 4–5, HTN 5–6, Chadlite 6–7, Chad 7+. HHTN is the top
     * half of the HTN band — the "clearly better-looking than everyone in the
     * room but not a model" zone the forums argue about most. Getting these
     * boundaries wrong is very visible: an earlier version had HTN starting at
     * 5.5, which labelled an 89th-percentile face "mid-tier normie".
     * Notes describe the tier itself; the percentile shown alongside always
     * comes from the actual result. */
    tiers: [
      { min: 8.0, label: 'Gigachad', note: 'beyond the range two photographs can support — treat it as "the measurements ran out of scale", not as a reading' },
      { min: 7.0, label: 'Chad', note: 'the top ≈0.1%; a region raters essentially never award and this tool cannot verify from two photos' },
      { min: 6.0, label: 'Chadlite', note: 'roughly the top 1–2%; strong structure almost everywhere the tool measures' },
      { min: 5.5, label: 'High-high-tier normie (HHTN)', note: 'roughly the top 7%; the upper half of the normie range, distinctly above average without reading as a model' },
      { min: 5.0, label: 'High-tier normie (HTN)', note: 'roughly the top 16%; clearly above average — the tier most people who "look good" actually sit in' },
      { min: 4.0, label: 'Mid-tier normie (MTN)', note: 'the band the median face sits in; PSL 4.0 is the 50th percentile by definition' },
      { min: 3.0, label: 'Low-tier normie (LTN)', note: 'below the population middle on measured geometry' },
      { min: 2.0, label: 'Sub-normie', note: 'well below the middle — check photo quality and landmark placement before taking this at face value' },
      { min: 0,   label: 'Far below the median', note: 'verify photo quality and landmark placement before trusting a result this extreme' }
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
  /* Softmax temperature over the RMS prototype distance, in the same units as
   * FACE_SHAPE_SCALES (1.0 = one scale unit off on every ratio). Sets how
   * decisive the reported percentages are. */
  const FACE_SHAPE_TEMP = 0.45;

  /* ===================== POPULATION DISTRIBUTIONS =========================
   * The single biggest calibration fix in FaceMetric v4.
   *
   * The old engine scored "distance from the middle of the reference range"
   * and then averaged ~30 such scores. Two things went wrong:
   *   1. Reference ranges are IDEAL bands, not population bands. Sitting inside
   *      one is not average — it is already good. Scoring 85–100 for "in range"
   *      and then averaging pushed every face into the same narrow composite.
   *   2. Averaging 30 weakly-related numbers is a central-limit machine. The
   *      spread collapsed, so every face landed in the same PSL bucket.
   *
   * The fix: give every metric an explicit POPULATION distribution (what an
   * ordinary face actually measures), so a value can be expressed as "how
   * unusual is this, in population standard deviations". Ranking then happens
   * against people, not against a convention.
   *
   * mean/sd are best-estimate population values for adults. Sources, in rough
   * order of contribution: Farkas anthropometric means and SDs (widths, ICD,
   * IPD, philtrum, palpebral fissure, face heights), cephalometric and
   * photogrammetric soft-tissue profile studies (convexity, nasolabial,
   * mentolabial, gonial, mandibular plane, E-line), fWHR literature, and — for
   * the handful of metrics only the community measures (ESR, midface ratio,
   * canthal tilt distributions) — the spread implied by community measuring
   * threads. They are documented estimates, not precision figures, and the UI
   * says so. Every one is a single editable number here.
   *
   * asym: how the community weights the two sides of the ideal band. 1.0 is
   * symmetric; >1 on a side means deviating that way is punished harder. This
   * fixes a real unfairness in the old model, where a BETTER-than-ideal value
   * (a very positive canthal tilt, a jaw wider than the "ideal" band, a chin
   * slightly ahead of the meridian) was penalised exactly as hard as the
   * recessed, weak version of the same feature.
   *
   * EVERY metric in IMPORTANCE needs figures for male, female AND neutral.
   * popFor() returns null when a sex is missing, and rating.js used to drop
   * those metrics silently — so with the default `sex: neutral`, the four
   * dimorphic entries below (fWHR, canthal tilt, jaw width, nasolabial) were
   * simply absent from the rating. That is 2 of the 8 importance-3 metrics and
   * the two features the community weights most heavily ("jaw is law", "hunter
   * eyes"), so a face whose strength IS its jaw and eye tilt was rated on
   * everything except its strengths: measured cost on the reported case
   * (Hernán Drago, front-only) was 0.8 PSL. The neutral figures are the pooled
   * two-sex distribution: mean = the average of the two, sd = the within-sex sd
   * widened by the between-sex split, √(sd² + ((m−f)/2)²). A test now fails if
   * any metric with an IMPORTANCE weight lacks figures for any sex.
   */
  const POP = {
    /* front */
    thirdsDeviation: { mean: 3.4, sd: 1.7 },
    lowerThirdRatio: { mean: 0.335, sd: 0.028 },
    chinHeightRatio: { mean: 0.665, sd: 0.028 },
    fwhr:            { male: { mean: 1.90, sd: 0.13 }, female: { mean: 1.84, sd: 0.13 }, neutral: { mean: 1.87, sd: 0.133 }, asym: { below: 1.2, above: 0.9 } },
    fifthsDeviation: { mean: 2.6, sd: 1.3 },
    eyeSpacing:      { mean: 1.00, sd: 0.09 },
    esr:             { mean: 0.455, sd: 0.022 },
    canthalTilt:     { male: { mean: 3.6, sd: 2.6 }, female: { mean: 4.6, sd: 2.6 }, neutral: { mean: 4.1, sd: 2.65 }, asym: { below: 1.35, above: 0.75 } },
    eyeAspect:       { mean: 0.315, sd: 0.040, asym: { below: 0.85, above: 1.2 } },
    midfaceRatio:    { mean: 1.02, sd: 0.070, asym: { below: 0.85, above: 1.35 } },
    noseIcd:         { mean: 1.03, sd: 0.115, asym: { below: 0.85, above: 1.25 } },
    mouthNose:       { mean: 1.50, sd: 0.130 },
    jawZygRatio:     { male: { mean: 0.790, sd: 0.055 }, female: { mean: 0.760, sd: 0.055 }, neutral: { mean: 0.775, sd: 0.057 }, asym: { below: 1.3, above: 0.7 } },
    philtrumRatio:   { mean: 0.205, sd: 0.028, asym: { below: 0.8, above: 1.3 } },
    lipRatio:        { mean: 0.66, sd: 0.130 },
    browEye:         { mean: 0.33, sd: 0.070 },
    templeWidth:     { mean: 0.845, sd: 0.050 },
    /* profile */
    pThirdsDeviation: { mean: 3.6, sd: 1.8 },
    convexity:        { mean: 168, sd: 5.5, asym: { below: 1.3, above: 0.9 } },
    nasofrontal:      { mean: 134, sd: 9 },
    nasolabial:       { male: { mean: 104, sd: 9 }, female: { mean: 108, sd: 9 }, neutral: { mean: 106, sd: 9.2 } },
    nasomental:       { mean: 128, sd: 6 },
    elineUpper:       { mean: -5.5, sd: 4.0, asym: { below: 0.9, above: 1.25 } },
    elineLower:       { mean: -2.5, sd: 3.5, asym: { below: 0.9, above: 1.25 } },
    mentolabial:      { mean: 122, sd: 12 },
    gonial:           { mean: 126, sd: 8, asym: { below: 0.8, above: 1.3 } },
    mandibularPlane:  { mean: 25, sd: 6 },
    foreheadSlope:    { mean: 12, sd: 6 },
    nasofacial:       { mean: 34.0, sd: 4.2 },
    chinProjection:   { mean: -6, sd: 6, asym: { below: 1.4, above: 0.7 } },
    cervicomental:    { mean: 115, sd: 14 }
  };
  /* Symmetry is scored by its own formula in measure.js, so it carries its own
   * population distribution for the same z-score treatment. */
  const SYMMETRY_POP = { mean: 82, sd: 9 };

  /* Attach the population block to each metric (single source of truth). */
  for (const id in POP) if (METRICS[id]) METRICS[id].pop = POP[id];

  /* Population spread of a metric, resolved per sex. */
  function popFor(def, sex) {
    const p = def && def.pop;
    if (!p) return null;
    const base = p[sex] || p.neutral || p;
    if (base.mean == null || base.sd == null) return null;
    return { mean: base.mean, sd: base.sd, asym: p.asym || base.asym || null };
  }

  /* ------------------------- COMPOSITE IMPORTANCE -------------------------
   * How much each metric counts toward the overall rating. The community does
   * not weight features evenly: eye area and the lower third / jaw are treated
   * as the make-or-break regions ("jaw is law", "eye area is the determining
   * feature"), chin projection and facial convexity dominate side-profile
   * judgement, and the fine angles are tie-breakers. Tier 3 = decisive,
   * 2 = important, 1 = supporting. */
  const IMPORTANCE = {
    canthalTilt: 3, jawZygRatio: 3, chinProjection: 3, midfaceRatio: 3,
    gonial: 3, convexity: 3, eyeAspect: 3, symmetry: 3,
    fwhr: 2, esr: 2, eyeSpacing: 2, philtrumRatio: 2, lipRatio: 2,
    nasolabial: 2, elineUpper: 2, elineLower: 2, nasofacial: 2,
    mouthNose: 2, lowerThirdRatio: 2, chinHeightRatio: 2,
    thirdsDeviation: 1, fifthsDeviation: 1, noseIcd: 1, browEye: 1,
    templeWidth: 1, nasofrontal: 1, nasomental: 1, mentolabial: 1,
    mandibularPlane: 1, foreheadSlope: 1, pThirdsDeviation: 1, cervicomental: 1
  };

  /* ------------------------- RATING CALIBRATION ---------------------------
   * The community's own rarity convention IS a normal distribution. Looksmax
   * rarity threads put PSL 4 at the 50th percentile, PSL 5 at 84.15%, PSL 6 at
   * 97.25% and PSL 7 at 99.87% — those are exactly Φ(0), Φ(1), Φ(2), Φ(3).
   * So the scale is simply:
   *
   *        PSL = 4 + z          (z = standard deviations above the median face)
   *
   * FaceMetric now targets that directly: it estimates where a face sits in the
   * population from the measurements, converts that percentile to z, and adds
   * 4. No arbitrary exponent, and the number means something checkable — "PSL
   * 5.5 ≈ top 7%" is a claim you can argue with.
   *
   * rho: assumed average correlation between metric z-scores. Facial metrics
   * are not independent (a well-developed maxilla shows up in half a dozen of
   * them at once), and this is what stops the aggregate from collapsing to the
   * mean. 0.45 is a moderate, deliberately conservative value; lower would make
   * extreme ratings easier to reach, higher would make them harder.
   * failoWeight: how much harder a below-average metric counts than an equally
   * above-average one — the community's "your worst feature is what people
   * see" rule. 1.0 would be neutral.
   */
  const CALIBRATION = {
    pslAtMedian: 4,      // PSL of the 50th-percentile face
    pslPerSd: 1,         // +1 SD = +1 PSL
    rho: 0.45,
    failoWeight: 1.35,
    /* Robust aggregation (see ratePopulation). The per-metric score
     * distributions are hard against a 100-point ceiling, so their lower tails
     * are both very long and the least reliable part of the model; without
     * these one weak or mis-placed measurement outvotes twenty good ones.
     *   limitRatio — a metric may not cost more than this many times what its
     *                own best possible value could earn (see softFloor).
     *   clampZ     — hard outer winsorization limit, belt and braces. */
    limitRatio: 2.5,
    clampZ: 2.5,
    minPsl: 1, maxPsl: 8,
    anchors: [           // shown in the UI as the calibration this targets
      { psl: 3, percentile: 15.9 }, { psl: 4, percentile: 50 },
      { psl: 5, percentile: 84.1 }, { psl: 6, percentile: 97.7 },
      { psl: 7, percentile: 99.87 }
    ]
  };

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
    { label: 'Looksmax.org — PSL rarity/percentile threads ("Explain PSL score rarity", "percentiles of each looks tier"): PSL 4 = 50th percentile, 5 = 84.15%, 6 = 97.25%, 7 = 99.87%. These are the normal-distribution points Φ(0..3), which is why FaceMetric now defines PSL = 4 + z directly.', kind: 'community', url: 'https://looksmax.org/threads/percentiles-of-each-looks-tier.656286/' },
    { label: 'Looksmax.org — tier band definitions used for the rating labels: LTN ≈3.5–4.5, MTN ≈4.5–5.5, HTN ≈5.5–6.5, Chadlite ≈6.5–7.5, Chad 7.5+', kind: 'community', url: 'https://looksmax.org/threads/what-psl-range-is-every-rating-at.1001634/' },
    { label: 'Looksmax.org — PSL↔normie-scale conversion threads (competing +2 / +3 / ×1.25 conventions). FaceMetric uses none of them as-is: +2 and +3 are not rank-preserving (they place the median face at 6/10 or 7/10, so a below-median result reads as above average). The 1–10 figure is anchored on the same distribution instead — 5.0/10 = the median face, +1.25 per SD, which coincides with the ×1.25 convention while stating what each point means.', kind: 'community', url: 'https://looksmax.org/threads/normie-scale-converted-into-psl-everyone-gtfih.496620/' },
    { label: 'Looksmax.org — ideal-ratio threads used to retune the community bands (fWHR ≈1.88, ESR 0.443–0.473, mouth:nose 1.5–1.62, midface 0.93–1.05, gonial ≈121°, canthal tilt ≈5.7°, thirds 33/30/35 rather than perfectly even)', kind: 'community', url: 'https://looksmax.org/threads/the-complete-guide-to-facial-ratios-and-angles.1736927/' },
    { label: 'Looksmax.org — side-profile guides ("Side Profile Guide", "Chinpill and the recessed side profile"): chin projection, gonial angle and facial convexity carry side-profile judgement, and a recessed chin is treated as the heaviest single failo', kind: 'community', url: 'https://looksmax.org/threads/side-profile-guide.39146/' },
    { label: 'Komori et al. — controlled face-rating study: averageness and symmetry had positive but modest effects on attractiveness ratings', kind: 'clinical', url: 'https://pubmed.ncbi.nlm.nih.gov/19394585/' },
    { label: 'Moreno Uribe et al. — objective 3-D facial shape and asymmetry measures versus human attractiveness ratings (313 adults)', kind: 'clinical', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5630144/' },
    { label: 'Looksmax.org — coloring & contrast guides (“Coloring Guide (Revamped)”, “The Coloring Bible”, “Complete Guide to Facial Contrast”): hair darkest, skin brightest, undertone quality; basis of the soft-factor bands', kind: 'community', url: 'https://looksmax.org/threads/coloring-guide-understanding-ideal-coloring-ways-to-improve-coloring-revamped.753433/' },
    { label: 'Barbering face-shape conventions (Man of Many, FashionBeans, salon guides): length/width + jaw/forehead ratios → oval, oblong, round, square, heart, diamond, triangle; haircut balancing rules', kind: 'mixed', url: 'https://manofmany.com/style/hairstyles-grooming/choose-hairstyle-face-shape' },
    { label: 'Qoves Studio — facial convexity angle measurement description', kind: 'mixed', url: 'https://www.qoves.com/insights/measurements/facial-convexity-angle' }
  ];

  const API = { METRICS, CATEGORIES, HARMONY, PSL_MODELS, PSL_EXPONENT, PSL_MIN, PSL_SPAN, PSL_MAX, RATING, DECILE, SOFT_FACTORS, FACE_SHAPES, FACE_SHAPE_SCALES, FACE_SHAPE_TEMP, SOURCES, POP, SYMMETRY_POP, popFor, IMPORTANCE, CALIBRATION };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.FM_REFS = API;
})(typeof window !== 'undefined' ? window : globalThis);

/* FaceMetric — landmark definitions.
 * Coordinate convention: all sides are IMAGE sides (left = left side of the
 * photo as displayed). For a mirrored selfie the subject's right eye is on
 * the image-left; the math is side-agnostic so this only affects labels.
 * tpl: normalized [x,y] on the schematic diagrams (0..1 box) — used for the
 * mini-diagram highlight and for predicting placement from a fitted template.
 * mp: MediaPipe FaceLandmarker (468/478-point mesh) seed index, or null.
 */
(function (root) {
  'use strict';

  const FRONT = [
    {
      id: 'f_trichion', name: 'Hairline centre', tech: 'Trichion', required: true, mp: 10, mpAdjust: 'hairline',
      tpl: [0.50, 0.075],
      instruction: 'Click the point where your hairline meets the middle of your forehead.',
      detail: 'The midline point of the natural hairline. If your hairline is receding, use the point where dense hair growth begins. If hair covers the forehead, pull it back before taking the photo.',
      mistakes: 'Clicking the top of the head, or the top of styled hair rather than where hair actually grows from the skin.',
      usedBy: ['thirds', 'foreheadHeight']
    },
    {
      id: 'f_glabella', name: 'Between the eyebrows', tech: 'Glabella', required: true, mp: 9,
      tpl: [0.50, 0.295],
      instruction: 'Click the smooth midline spot between your eyebrows, level with the brow ridge.',
      detail: 'The most prominent midline point between the eyebrows, roughly level with the top of the brows.',
      mistakes: 'Clicking too low (on the nose bridge) or on one eyebrow instead of the midline.',
      usedBy: ['thirds', 'fwhr']
    },
    {
      id: 'f_nasion', name: 'Nose bridge root', tech: 'Nasion (soft tissue)', required: true, mp: 168,
      tpl: [0.50, 0.335],
      instruction: 'Click the deepest midline point of the nose bridge, between the eyes.',
      detail: 'The dip where the nose meets the forehead, level with or slightly below the inner eye corners.',
      mistakes: 'Clicking too high (glabella) or halfway down the nose.',
      usedBy: ['symmetry', 'centerline']
    },
    {
      id: 'f_pupil_L', name: 'Left pupil centre', tech: 'Pupil centre (image-left)', required: true, side: 'L', pair: 'f_pupil_R', mp: 468,
      tpl: [0.355, 0.380],
      instruction: 'Click the exact centre of the pupil of the eye on the LEFT side of the photo.',
      detail: 'The dark centre of the iris. Look straight into the camera so the pupil is centred in the eye.',
      mistakes: 'Clicking a reflection/catchlight instead of the geometric centre of the pupil.',
      usedBy: ['ipd', 'esr', 'midfaceRatio', 'symmetry']
    },
    {
      id: 'f_pupil_R', name: 'Right pupil centre', tech: 'Pupil centre (image-right)', required: true, side: 'R', pair: 'f_pupil_L', mp: 473,
      tpl: [0.645, 0.380],
      instruction: 'Click the exact centre of the pupil of the eye on the RIGHT side of the photo.',
      detail: 'The dark centre of the iris of the image-right eye.',
      mistakes: 'Clicking a reflection/catchlight instead of the geometric centre.',
      usedBy: ['ipd', 'esr', 'midfaceRatio', 'symmetry']
    },
    {
      id: 'f_endo_L', name: 'Left inner eye corner', tech: 'Endocanthion (image-left)', required: true, side: 'L', pair: 'f_endo_R', mp: 133,
      tpl: [0.425, 0.383],
      instruction: 'Click the inner corner (nose side) of the eye on the LEFT side of the photo.',
      detail: 'Where the upper and lower eyelids meet next to the nose. Include the small pink caruncle: click where the eyelid margins actually meet.',
      mistakes: 'Clicking on the tear duct bump instead of the actual corner, or clicking on the nose bridge.',
      usedBy: ['icd', 'eyeSpacing', 'canthalTilt', 'fifths', 'noseIcd']
    },
    {
      id: 'f_endo_R', name: 'Right inner eye corner', tech: 'Endocanthion (image-right)', required: true, side: 'R', pair: 'f_endo_L', mp: 362,
      tpl: [0.575, 0.383],
      instruction: 'Click the inner corner (nose side) of the eye on the RIGHT side of the photo.',
      detail: 'Where the upper and lower eyelids meet next to the nose, image-right eye.',
      mistakes: 'Clicking on the tear duct bump instead of the corner.',
      usedBy: ['icd', 'eyeSpacing', 'canthalTilt', 'fifths', 'noseIcd']
    },
    {
      id: 'f_exo_L', name: 'Left outer eye corner', tech: 'Exocanthion (image-left)', required: true, side: 'L', pair: 'f_exo_R', mp: 33,
      tpl: [0.285, 0.376],
      instruction: 'Click the outer corner of the eye on the LEFT side of the photo.',
      detail: 'The point where the upper and lower eyelids meet on the temple side.',
      mistakes: 'Clicking where eyelashes end rather than where the lid margins meet; clicking the highlight of the sclera.',
      usedBy: ['canthalTilt', 'eyeSpacing', 'fifths', 'eyeAspect']
    },
    {
      id: 'f_exo_R', name: 'Right outer eye corner', tech: 'Exocanthion (image-right)', required: true, side: 'R', pair: 'f_exo_L', mp: 263,
      tpl: [0.715, 0.376],
      instruction: 'Click the outer corner of the eye on the RIGHT side of the photo.',
      detail: 'The point where the upper and lower eyelids meet on the temple side, image-right eye.',
      mistakes: 'Clicking where eyelashes end rather than the lid-margin junction.',
      usedBy: ['canthalTilt', 'eyeSpacing', 'fifths', 'eyeAspect']
    },
    {
      id: 'f_lidtop_L', name: 'Left upper eyelid edge', tech: 'Palpebrale superius (image-left)', required: true, side: 'L', pair: 'f_lidtop_R', mp: 159,
      tpl: [0.355, 0.357],
      instruction: 'Click the highest point of the visible eye opening (upper lid margin) of the LEFT eye, directly above the pupil.',
      detail: 'The edge of the upper eyelid where it crosses above the pupil — the top of the visible white/iris area, not the eyelid crease.',
      mistakes: 'Clicking the eyelid crease or the eyebrow instead of the lid margin.',
      usedBy: ['eyeAspect']
    },
    {
      id: 'f_lidtop_R', name: 'Right upper eyelid edge', tech: 'Palpebrale superius (image-right)', required: true, side: 'R', pair: 'f_lidtop_L', mp: 386,
      tpl: [0.645, 0.357],
      instruction: 'Click the highest point of the visible eye opening of the RIGHT eye, directly above the pupil.',
      detail: 'The upper lid margin above the pupil, image-right eye.',
      mistakes: 'Clicking the eyelid crease instead of the lid margin.',
      usedBy: ['eyeAspect']
    },
    {
      id: 'f_lidbot_L', name: 'Left lower eyelid edge', tech: 'Palpebrale inferius (image-left)', required: true, side: 'L', pair: 'f_lidbot_R', mp: 145,
      tpl: [0.355, 0.403],
      instruction: 'Click the lowest point of the visible eye opening (lower lid margin) of the LEFT eye, directly below the pupil.',
      detail: 'The edge of the lower eyelid below the pupil — bottom of the visible eye opening.',
      mistakes: 'Clicking on the lower-lid skin or eye bag rather than the lid margin.',
      usedBy: ['eyeAspect']
    },
    {
      id: 'f_lidbot_R', name: 'Right lower eyelid edge', tech: 'Palpebrale inferius (image-right)', required: true, side: 'R', pair: 'f_lidbot_L', mp: 374,
      tpl: [0.645, 0.403],
      instruction: 'Click the lowest point of the visible eye opening of the RIGHT eye, directly below the pupil.',
      detail: 'The lower lid margin below the pupil, image-right eye.',
      mistakes: 'Clicking on lower-lid skin rather than the lid margin.',
      usedBy: ['eyeAspect']
    },
    {
      id: 'f_zygion_L', name: 'Left cheekbone (widest)', tech: 'Zygion (image-left)', required: true, side: 'L', pair: 'f_zygion_R', mp: 234,
      tpl: [0.125, 0.465],
      instruction: 'Click the widest visible point of the cheekbone on the LEFT side of the photo — the outermost edge of the face at cheekbone level.',
      detail: 'The most lateral point of the face silhouette at the level of the cheekbones (usually a little below the outer eye corner).',
      mistakes: 'Clicking on the ear, or on the jaw further down. Follow the face outline at cheekbone height.',
      usedBy: ['bizygomatic', 'fwhr', 'esr', 'fifths', 'jawZygRatio']
    },
    {
      id: 'f_zygion_R', name: 'Right cheekbone (widest)', tech: 'Zygion (image-right)', required: true, side: 'R', pair: 'f_zygion_L', mp: 454,
      tpl: [0.875, 0.465],
      instruction: 'Click the widest visible point of the cheekbone on the RIGHT side of the photo.',
      detail: 'The most lateral point of the face silhouette at cheekbone level, image-right side.',
      mistakes: 'Clicking on the ear or on the jaw. Stay at cheekbone height.',
      usedBy: ['bizygomatic', 'fwhr', 'esr', 'fifths', 'jawZygRatio']
    },
    {
      id: 'f_alare_L', name: 'Left nostril edge', tech: 'Alare (image-left)', required: true, side: 'L', pair: 'f_alare_R', mp: 129,
      tpl: [0.425, 0.560],
      instruction: 'Click the widest outer edge of the nostril wing on the LEFT side of the photo.',
      detail: 'The most lateral point of the nostril wing (ala) — the widest part of the nose.',
      mistakes: 'Clicking inside the nostril opening or on the cheek crease next to the nose.',
      usedBy: ['noseWidth', 'noseIcd', 'mouthNose']
    },
    {
      id: 'f_alare_R', name: 'Right nostril edge', tech: 'Alare (image-right)', required: true, side: 'R', pair: 'f_alare_L', mp: 358,
      tpl: [0.575, 0.560],
      instruction: 'Click the widest outer edge of the nostril wing on the RIGHT side of the photo.',
      detail: 'The most lateral point of the image-right nostril wing.',
      mistakes: 'Clicking inside the nostril or on the cheek.',
      usedBy: ['noseWidth', 'noseIcd', 'mouthNose']
    },
    {
      id: 'f_subnasale', name: 'Nose–lip junction', tech: 'Subnasale', required: true, mp: 2,
      tpl: [0.50, 0.585],
      instruction: 'Click the midline point where the base of the nose meets the upper lip.',
      detail: 'The point where the columella (the strip between the nostrils) merges into the skin of the upper lip.',
      mistakes: 'Clicking the nose tip, or too low on the philtrum.',
      usedBy: ['thirds', 'lowerThird', 'philtrum', 'symmetry']
    },
    {
      id: 'f_cheilion_L', name: 'Left mouth corner', tech: 'Cheilion (image-left)', required: true, side: 'L', pair: 'f_cheilion_R', mp: 61,
      tpl: [0.375, 0.668],
      instruction: 'Click the corner of the mouth on the LEFT side of the photo.',
      detail: 'The exact point where the upper and lower lips meet at the corner. Keep the mouth relaxed and closed.',
      mistakes: 'Clicking on a smile crease beyond the actual lip corner.',
      usedBy: ['mouthWidth', 'mouthNose', 'symmetry']
    },
    {
      id: 'f_cheilion_R', name: 'Right mouth corner', tech: 'Cheilion (image-right)', required: true, side: 'R', pair: 'f_cheilion_L', mp: 291,
      tpl: [0.625, 0.668],
      instruction: 'Click the corner of the mouth on the RIGHT side of the photo.',
      detail: 'Where upper and lower lips meet at the image-right corner.',
      mistakes: 'Clicking a smile crease beyond the lip corner.',
      usedBy: ['mouthWidth', 'mouthNose', 'symmetry']
    },
    {
      id: 'f_ls', name: 'Top of upper lip', tech: 'Labiale superius', required: true, mp: 0,
      tpl: [0.50, 0.645],
      instruction: 'Click the midline top edge of the red part of your upper lip (the “Cupid’s bow” centre).',
      detail: 'The highest midline point of the upper vermilion border.',
      mistakes: 'Clicking one of the Cupid’s-bow peaks instead of the midline dip, or clicking on skin above the lip.',
      usedBy: ['philtrum', 'lipRatio', 'fwhr', 'midfaceRatio']
    },
    {
      id: 'f_stomion', name: 'Lip contact line', tech: 'Stomion', required: true, mp: 13, mpAdjust: 'stomion',
      tpl: [0.50, 0.672],
      instruction: 'Click the midline point where your upper and lower lips touch.',
      detail: 'The midpoint of the horizontal line where the closed lips meet.',
      mistakes: 'Clicking with the mouth slightly open — close the lips gently, without pressing.',
      usedBy: ['lowerThird', 'lipRatio', 'chinHeight']
    },
    {
      id: 'f_li', name: 'Bottom of lower lip', tech: 'Labiale inferius', required: true, mp: 17,
      tpl: [0.50, 0.700],
      instruction: 'Click the midline bottom edge of the red part of your lower lip.',
      detail: 'The lowest midline point of the lower vermilion border, where the red lip meets chin skin.',
      mistakes: 'Clicking in the shadow of the chin crease below the lip.',
      usedBy: ['lipRatio']
    },
    {
      id: 'f_menton', name: 'Bottom of chin', tech: 'Menton (soft tissue)', required: true, mp: 152,
      tpl: [0.50, 0.800],
      instruction: 'Click the lowest central point of your chin, on the outline of the face.',
      detail: 'The lowest midline point of the chin on the jaw outline — the very bottom of the face.',
      mistakes: 'Clicking under the chin in shadow, or on the chin crease above the actual bottom edge.',
      usedBy: ['thirds', 'lowerThird', 'fwhr', 'chinHeight', 'symmetry']
    },
    {
      id: 'f_gonion_L', name: 'Left jaw corner', tech: 'Gonion (image-left)', required: true, side: 'L', pair: 'f_gonion_R', mp: 58,
      tpl: [0.205, 0.625],
      instruction: 'Click the corner (angle) of the jaw on the LEFT side of the photo — where the jawline turns up toward the ear.',
      detail: 'The most lateral, most angular point of the lower jaw, below and in front of the earlobe.',
      mistakes: 'Clicking on the earlobe, the neck, or too far forward along the jawline.',
      usedBy: ['bigonial', 'jawZygRatio', 'symmetry']
    },
    {
      id: 'f_gonion_R', name: 'Right jaw corner', tech: 'Gonion (image-right)', required: true, side: 'R', pair: 'f_gonion_L', mp: 288,
      tpl: [0.795, 0.625],
      instruction: 'Click the corner (angle) of the jaw on the RIGHT side of the photo.',
      detail: 'The most lateral angular point of the lower jaw, image-right side.',
      mistakes: 'Clicking the earlobe or the neck.',
      usedBy: ['bigonial', 'jawZygRatio', 'symmetry']
    },
    {
      id: 'f_browpeak_L', name: 'Left eyebrow peak', tech: 'Eyebrow apex (image-left)', required: false, side: 'L', pair: 'f_browpeak_R', mp: 105,
      tpl: [0.335, 0.318],
      instruction: 'Optional: click the highest point of the eyebrow on the LEFT side of the photo.',
      detail: 'The highest point of the upper edge of the eyebrow.',
      mistakes: 'Clicking mid-brow thickness rather than the top edge.',
      usedBy: ['browEye', 'symmetry']
    },
    {
      id: 'f_browpeak_R', name: 'Right eyebrow peak', tech: 'Eyebrow apex (image-right)', required: false, side: 'R', pair: 'f_browpeak_L', mp: 334,
      tpl: [0.665, 0.318],
      instruction: 'Optional: click the highest point of the eyebrow on the RIGHT side of the photo.',
      detail: 'The highest point of the upper edge of the image-right eyebrow.',
      mistakes: 'Clicking mid-brow thickness rather than the top edge.',
      usedBy: ['browEye', 'symmetry']
    },
    {
      id: 'f_temple_L', name: 'Left temple width', tech: 'Frontotemporale (image-left)', required: false, side: 'L', pair: 'f_temple_R', mp: 54,
      tpl: [0.235, 0.285],
      instruction: 'Optional: click the outline of the face at temple level on the LEFT side, level with the upper eyebrow.',
      detail: 'The face silhouette edge at forehead/temple height.',
      mistakes: 'Clicking on hair that overhangs the temple.',
      usedBy: ['templeWidth']
    },
    {
      id: 'f_temple_R', name: 'Right temple width', tech: 'Frontotemporale (image-right)', required: false, side: 'R', pair: 'f_temple_L', mp: 284,
      tpl: [0.765, 0.285],
      instruction: 'Optional: click the outline of the face at temple level on the RIGHT side.',
      detail: 'The image-right face silhouette edge at temple height.',
      mistakes: 'Clicking on overhanging hair.',
      usedBy: ['templeWidth']
    }
  ];

  /* Profile templates are authored for a face pointing LEFT (nose toward
   * image-left). If the photo faces right, x is mirrored via faceDir. */
  const PROFILE = [
    {
      id: 'p_trichion', name: 'Hairline (profile)', tech: 'Trichion (profile)', required: true, mp: null,
      tpl: [0.435, 0.085],
      instruction: 'Click where your hairline meets the forehead skin, at the top of the forehead curve.',
      detail: 'The front edge of hair growth on the forehead, seen from the side.',
      mistakes: 'Clicking on combed-forward hair instead of the actual hairline.',
      usedBy: ['pThirds', 'foreheadSlope']
    },
    {
      id: 'p_glabella', name: 'Brow ridge (profile)', tech: 'Glabella (profile)', required: true, mp: null,
      tpl: [0.300, 0.285],
      instruction: 'Click the most forward point of the forehead/brow ridge, just above the nose root.',
      detail: 'On the profile outline: the most projected point between the eyebrows.',
      mistakes: 'Clicking the eyebrow hair rather than the skin outline; clicking too high on the forehead.',
      usedBy: ['convexity', 'nasofrontal', 'nasofacial', 'foreheadSlope', 'pThirds']
    },
    {
      id: 'p_nasion', name: 'Nose root dip (profile)', tech: 'Nasion (profile)', required: true, mp: null,
      tpl: [0.315, 0.340],
      instruction: 'Click the deepest dip of the profile outline where the nose meets the forehead.',
      detail: 'The most recessed point of the curve between brow ridge and nose bridge, roughly level with the eyes.',
      mistakes: 'Clicking too low on the bony bridge — find the deepest point of the dip.',
      usedBy: ['nasofrontal', 'nasomental', 'nasofacial', 'chinProjection']
    },
    {
      id: 'p_pronasale', name: 'Nose tip', tech: 'Pronasale', required: true, mp: null,
      tpl: [0.250, 0.520],
      instruction: 'Click the most forward point of your nose tip.',
      detail: 'The most projected point of the nose on the profile outline.',
      mistakes: 'Clicking the top of the tip instead of the most forward point.',
      usedBy: ['nasofrontal', 'nasomental', 'eline', 'nasofacial', 'nasolabial']
    },
    {
      id: 'p_columella', name: 'Under-nose strip', tech: 'Columella point', required: false, mp: null,
      tpl: [0.295, 0.552],
      instruction: 'Optional: click the midpoint of the underside of the nose, halfway between the tip and where the nose meets the lip.',
      detail: 'On the underside of the nose: the mid-point of the columella outline. Improves nasolabial-angle accuracy.',
      mistakes: 'Clicking inside the nostril shadow.',
      usedBy: ['nasolabial']
    },
    {
      id: 'p_subnasale', name: 'Nose–lip junction (profile)', tech: 'Subnasale (profile)', required: true, mp: null,
      tpl: [0.335, 0.565],
      instruction: 'Click the point where the base of the nose meets the upper lip on the profile outline.',
      detail: 'The inflection point where the underside of the nose turns into the upper-lip skin.',
      mistakes: 'Clicking on the lip itself or under the nostril shadow.',
      usedBy: ['convexity', 'nasolabial', 'pThirds']
    },
    {
      id: 'p_ls', name: 'Upper lip (profile)', tech: 'Labiale superius (profile)', required: true, mp: null,
      tpl: [0.330, 0.620],
      instruction: 'Click the most forward point of the red part of your upper lip.',
      detail: 'The most projected point of the upper lip vermilion on the outline.',
      mistakes: 'Clicking the skin above the lip rather than the lip itself.',
      usedBy: ['nasolabial', 'eline']
    },
    {
      id: 'p_li', name: 'Lower lip (profile)', tech: 'Labiale inferius (profile)', required: true, mp: null,
      tpl: [0.345, 0.685],
      instruction: 'Click the most forward point of the red part of your lower lip.',
      detail: 'The most projected point of the lower lip vermilion on the outline.',
      mistakes: 'Clicking the chin crease below the lip.',
      usedBy: ['eline', 'mentolabial']
    },
    {
      id: 'p_sublabiale', name: 'Chin crease', tech: 'Sublabiale / mentolabial fold', required: true, mp: null,
      tpl: [0.365, 0.722],
      instruction: 'Click the deepest point of the crease between your lower lip and chin.',
      detail: 'The most recessed point of the fold between lower lip and chin on the outline.',
      mistakes: 'Clicking on the lower lip or on the chin prominence instead of the deepest crease point.',
      usedBy: ['mentolabial']
    },
    {
      id: 'p_pogonion', name: 'Chin front', tech: 'Pogonion (soft tissue)', required: true, mp: null,
      tpl: [0.355, 0.780],
      instruction: 'Click the most forward point of your chin on the profile outline.',
      detail: 'The most projected point of the chin, not the lowest point.',
      mistakes: 'Clicking the bottom of the chin (that is the next point) instead of the most forward point.',
      usedBy: ['convexity', 'nasomental', 'nasofacial', 'eline', 'mentolabial', 'chinProjection']
    },
    {
      id: 'p_menton', name: 'Chin bottom (profile)', tech: 'Menton (profile)', required: true, mp: null,
      tpl: [0.405, 0.830],
      instruction: 'Click the lowest point of your chin, where the jawline begins to turn back under the face.',
      detail: 'The lowest point of the chin outline before it curves toward the neck.',
      mistakes: 'Clicking under the jaw in shadow.',
      usedBy: ['pThirds', 'gonial', 'mandibularPlane', 'cervicomental']
    },
    {
      id: 'p_gonion', name: 'Jaw corner (profile)', tech: 'Gonion (profile)', required: true, mp: null,
      tpl: [0.605, 0.720],
      instruction: 'Click the visible corner of the jaw beneath the ear, where the jawline angles upward.',
      detail: 'The corner of the mandible: the point where the horizontal jawline turns up toward the ear.',
      mistakes: 'Clicking the earlobe, or a point on the neck behind the jaw.',
      usedBy: ['gonial', 'mandibularPlane']
    },
    {
      id: 'p_tragion', name: 'Ear canal notch', tech: 'Tragion', required: true, mp: null,
      tpl: [0.650, 0.420],
      instruction: 'Click the small notch at the top of the ear-canal flap (the little bump in front of the ear hole).',
      detail: 'The notch just above the tragus, at the front of the ear canal. Used as a horizontal reference (Frankfort plane).',
      mistakes: 'Clicking the middle of the ear or the earlobe.',
      usedBy: ['gonial', 'frankfort', 'mandibularPlane', 'chinProjection']
    },
    {
      id: 'p_exo', name: 'Eye corner (profile)', tech: 'Exocanthion (profile)', required: true, mp: null,
      tpl: [0.425, 0.385],
      instruction: 'Click the visible outer corner of the eye.',
      detail: 'The junction of upper and lower eyelids on the visible eye.',
      mistakes: 'Clicking on eyelashes rather than the corner.',
      usedBy: ['frankfort']
    },
    {
      id: 'p_orbitale', name: 'Under-eye rim', tech: 'Orbitale (soft tissue)', required: false, mp: null,
      tpl: [0.435, 0.435],
      instruction: 'Optional: click the lowest point of the bony rim you can feel/see under the eye.',
      detail: 'The lowest point of the eye socket rim. With the tragion, this defines the Frankfort horizontal reference; placing it improves several profile angles.',
      mistakes: 'Clicking on the cheekbone too far below the eye.',
      usedBy: ['frankfort', 'mandibularPlane', 'chinProjection']
    },
    {
      id: 'p_cervical', name: 'Neck–chin junction', tech: 'Cervical point', required: false, mp: null,
      tpl: [0.555, 0.885],
      instruction: 'Optional: click the innermost point of the angle between the underside of your chin and the front of your neck.',
      detail: 'The deepest point of the “notch” where the under-chin line meets the neck line.',
      mistakes: 'Clicking on the Adam’s apple, which is lower on the throat.',
      usedBy: ['cervicomental']
    },
    {
      id: 'p_neck', name: 'Throat point', tech: 'Neck point', required: false, mp: null,
      tpl: [0.590, 0.975],
      instruction: 'Optional: click a point on the front outline of your throat, a few centimetres below the neck–chin junction.',
      detail: 'Any clear point on the front neck outline below the cervical point; defines the neck line direction.',
      mistakes: 'Clicking on clothing or shadow instead of the skin outline.',
      usedBy: ['cervicomental']
    }
  ];

  function byId(list) {
    const m = {};
    list.forEach(function (d) { m[d.id] = d; });
    return m;
  }

  const API = {
    FRONT: FRONT,
    PROFILE: PROFILE,
    FRONT_BY_ID: byId(FRONT),
    PROFILE_BY_ID: byId(PROFILE),
    forPhoto: function (photo) { return photo === 'front' ? FRONT : PROFILE; },
    defsById: function (photo) { return photo === 'front' ? API.FRONT_BY_ID : API.PROFILE_BY_ID; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.FM_LANDMARKS = API;
})(typeof window !== 'undefined' ? window : globalThis);

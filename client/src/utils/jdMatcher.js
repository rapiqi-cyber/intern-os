import keywordData from "../data/semiconductorKeywords.json";

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function matchesAlias(text, alias) {
  const pattern = new RegExp(`(?<![a-z0-9])${escapeRegex(alias)}(?![a-z0-9])`, "i");
  return pattern.test(text);
}

export function analyzeJobDescription(jdText, rolePreset = "general", userSkillOverrides = {}) {
  const text = (jdText || "").toLowerCase();
  const multipliers = keywordData.rolePresets[rolePreset] || keywordData.rolePresets.general;

  const matched = [];
  const missing = [];
  let totalWeight = 0;
  let earnedWeight = 0;

  for (const item of keywordData.keywords) {
    const foundAlias = item.aliases.find((alias) => matchesAlias(text, alias));
    if (!foundAlias) continue;

    const effectiveWeight = item.weight * (multipliers[item.category] ?? 1);
    const hasSkill =
      Object.prototype.hasOwnProperty.call(userSkillOverrides, item.id)
        ? Boolean(userSkillOverrides[item.id])
        : Boolean(item.hasSkill);

    totalWeight += effectiveWeight;

    const result = {
      id: item.id,
      term: item.term,
      category: keywordData.categories[item.category] || item.category,
      foundAs: foundAlias,
      weight: Number(effectiveWeight.toFixed(1)),
      hasSkill
    };

    if (hasSkill) {
      earnedWeight += effectiveWeight;
      matched.push(result);
    } else {
      missing.push(result);
    }
  }

  matched.sort((a, b) => b.weight - a.weight);
  missing.sort((a, b) => b.weight - a.weight);

  const score = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;

  return {
    score,
    rolePreset,
    totalFound: matched.length + missing.length,
    matched,
    missing
  };
}

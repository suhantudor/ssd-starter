export const PROFILE_PRESETS = {
  lite: {
    name: "lite",
    phases: ["SPEC", "BUILD", "VERIFY", "DONE"],
    requireScenarios: false,
    guardMode: "advisory",
    enforceTransitions: false,
    requireNegativeTags: false,
    requireVerification: false,
    guardShellCommands: false,
  },
  standard: {
    name: "standard",
    phases: ["SPEC", "SCENARIOS", "TESTS", "BUILD", "VERIFY", "DONE"],
    requireScenarios: true,
    guardMode: "advisory",
    enforceTransitions: false,
    requireNegativeTags: false,
    requireVerification: false,
    guardShellCommands: false,
  },
  strict: {
    name: "strict",
    phases: ["SPEC", "SCENARIOS", "TESTS", "BUILD", "VERIFY", "SECURITY_REVIEW", "DONE"],
    requireScenarios: true,
    guardMode: "strict",
    enforceTransitions: true,
    requireNegativeTags: true,
    requireVerification: true,
    guardShellCommands: true,
  },
};

export const VALID_PROFILES = Object.keys(PROFILE_PRESETS);

export const SPEC_TYPES = {
  feature: {
    name: "feature",
    phases: null, // Inherits project profile phases
    requireScenarios: null, // Inherits project profile
  },
  bugfix: {
    name: "bugfix",
    phases: ["SPEC", "BUILD", "VERIFY", "DONE"],
    requireScenarios: false,
  },
  hotfix: {
    name: "hotfix",
    phases: ["SPEC", "BUILD", "VERIFY", "DONE"],
    requireScenarios: false,
  },
  refactor: {
    name: "refactor",
    phases: ["SPEC", "TESTS", "BUILD", "VERIFY", "DONE"],
    requireScenarios: false,
  },
  spike: {
    name: "spike",
    phases: ["SPEC", "BUILD", "DONE"],
    requireScenarios: false,
  },
  chore: {
    name: "chore",
    phases: ["SPEC", "BUILD", "VERIFY", "DONE"],
    requireScenarios: false,
  },
};

export const VALID_SPEC_TYPES = Object.keys(SPEC_TYPES);

export function resolveProfile(config) {
  const name = String(config?.profile || "standard").trim().toLowerCase();
  return PROFILE_PRESETS[name] || PROFILE_PRESETS.standard;
}

export function resolveSpecType(state) {
  const raw = String(state?.type || "feature").trim().toLowerCase();
  return SPEC_TYPES[raw] || SPEC_TYPES.feature;
}

export function resolveEffectivePhases(config, state = null) {
  if (Array.isArray(config?.lifecycle?.phases) && config.lifecycle.phases.length > 0) {
    return config.lifecycle.phases.map((p) => String(p).trim().toUpperCase()).filter(Boolean);
  }
  const profile = resolveProfile(config);
  const specType = resolveSpecType(state);
  if (profile.name !== "strict" && Array.isArray(specType.phases) && specType.phases.length > 0) {
    return [...specType.phases];
  }
  return [...profile.phases];
}

export function isScenariosRequired(config, state = null) {
  const profile = resolveProfile(config);
  if (profile.name === "strict") {
    return true;
  }
  const specType = resolveSpecType(state);
  if (typeof specType.requireScenarios === "boolean") {
    return specType.requireScenarios;
  }
  return Boolean(profile.requireScenarios);
}

export function validatePhaseTransition(config, state, nextPhase) {
  const target = String(nextPhase || "").trim().toUpperCase();
  const effectivePhases = resolveEffectivePhases(config, state);
  if (!effectivePhases.includes(target)) {
    return {
      ok: false,
      reason: `Invalid phase "${target}" for ${state?.type || "feature"} spec under profile "${resolveProfile(config).name}". Valid phases: ${effectivePhases.join(", ")}`,
    };
  }

  const profile = resolveProfile(config);
  const enforce =
    typeof config?.lifecycle?.enforceTransitions === "boolean"
      ? config.lifecycle.enforceTransitions
      : Boolean(profile.enforceTransitions);

  if (!enforce) {
    return { ok: true, effectivePhases };
  }

  const current = String(state?.phase || effectivePhases[0]).trim().toUpperCase();
  if (current === target) {
    return { ok: true, effectivePhases };
  }

  const customTransitions = config?.lifecycle?.transitions;
  if (customTransitions && typeof customTransitions === "object" && Array.isArray(customTransitions[current])) {
    const allowed = customTransitions[current].map((p) => String(p).trim().toUpperCase());
    if (!allowed.includes(target)) {
      return {
        ok: false,
        reason: `Transition ${current} -> ${target} is not allowed. Allowed from ${current}: ${allowed.join(", ") || "(none)"}.`,
      };
    }
    return { ok: true, effectivePhases };
  }

  const curIdx = effectivePhases.indexOf(current);
  const nextIdx = effectivePhases.indexOf(target);
  if (curIdx !== -1 && nextIdx !== -1) {
    // Allow stepping forward by 1 phase OR moving back to an earlier phase for rework
    if (nextIdx <= curIdx + 1) {
      return { ok: true, effectivePhases };
    }
    return {
      ok: false,
      reason: `Strict transition guard blocked jump ${current} -> ${target}. Next allowed phase: ${effectivePhases[curIdx + 1]}.`,
    };
  }

  return { ok: true, effectivePhases };
}

export function resolveWorkspaceForPath(config, relPath) {
  const workspaces = config?.workspaces;
  if (!workspaces || typeof workspaces !== "object") {
    return null;
  }
  const cleanRel = String(relPath || "").replaceAll("\\", "/").replace(/^\.\//, "");
  let best = null;
  for (const [name, ws] of Object.entries(workspaces)) {
    if (!ws || typeof ws !== "object" || typeof ws.path !== "string") {
      continue;
    }
    const wsPath = ws.path.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
    if (cleanRel === wsPath || cleanRel.startsWith(`${wsPath}/`)) {
      if (!best || wsPath.length > best.path.length) {
        best = { name, path: wsPath, config: ws };
      }
    }
  }
  return best;
}

export function resolveWorkspaceForSpec(config, state) {
  const wsName = typeof state?.workspace === "string" ? state.workspace.trim() : "";
  if (!wsName || !config?.workspaces || typeof config.workspaces !== "object") {
    return null;
  }
  const ws = config.workspaces[wsName];
  if (!ws || typeof ws !== "object") {
    return null;
  }
  return { name: wsName, ...ws };
}

export function getEffectiveVerifyCommands(config, state = null) {
  const ws = resolveWorkspaceForSpec(config, state);
  if (ws && Array.isArray(ws.verifyCommands) && ws.verifyCommands.length > 0) {
    return [...ws.verifyCommands];
  }
  return Array.isArray(config?.conventions?.verifyCommands) ? [...config.conventions.verifyCommands] : [];
}

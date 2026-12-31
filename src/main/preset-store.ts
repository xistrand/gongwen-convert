import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { DEFAULT_FORMAT_PROFILE, FormatProfile } from '../engine/spec';
import type { FormatPreset, PresetStoreData } from '../engine/types';

export const STANDARD_PRESET_ID = 'standard-gb';

function buildStandardPreset(): FormatPreset {
  return {
    id: STANDARD_PRESET_ID,
    name: '标准公文（国标默认）',
    readonly: true,
    updatedAt: '2026-12-31',
    profile: { ...DEFAULT_FORMAT_PROFILE },
  };
}

function getStorePath(): string {
  return path.join(app.getPath('userData'), 'presets.json');
}

function sanitizeProfile(input?: Partial<FormatProfile>): FormatProfile {
  return {
    titleFont: (input?.titleFont || DEFAULT_FORMAT_PROFILE.titleFont).trim() || DEFAULT_FORMAT_PROFILE.titleFont,
    titleSizeHalfPt: Number(input?.titleSizeHalfPt) || DEFAULT_FORMAT_PROFILE.titleSizeHalfPt,
    titleLineExactPt: Number(input?.titleLineExactPt) || DEFAULT_FORMAT_PROFILE.titleLineExactPt,
    level1Font: (input?.level1Font || DEFAULT_FORMAT_PROFILE.level1Font).trim() || DEFAULT_FORMAT_PROFILE.level1Font,
    level1SizeHalfPt: Number(input?.level1SizeHalfPt) || DEFAULT_FORMAT_PROFILE.level1SizeHalfPt,
    level2Font: (input?.level2Font || DEFAULT_FORMAT_PROFILE.level2Font).trim() || DEFAULT_FORMAT_PROFILE.level2Font,
    level2SizeHalfPt: Number(input?.level2SizeHalfPt) || DEFAULT_FORMAT_PROFILE.level2SizeHalfPt,
    level3Font: (input?.level3Font || DEFAULT_FORMAT_PROFILE.level3Font).trim() || DEFAULT_FORMAT_PROFILE.level3Font,
    level3SizeHalfPt: Number(input?.level3SizeHalfPt) || DEFAULT_FORMAT_PROFILE.level3SizeHalfPt,
    level4Font: (input?.level4Font || DEFAULT_FORMAT_PROFILE.level4Font).trim() || DEFAULT_FORMAT_PROFILE.level4Font,
    level4SizeHalfPt: Number(input?.level4SizeHalfPt) || DEFAULT_FORMAT_PROFILE.level4SizeHalfPt,
    bodyFont: (input?.bodyFont || DEFAULT_FORMAT_PROFILE.bodyFont).trim() || DEFAULT_FORMAT_PROFILE.bodyFont,
    bodySizeHalfPt: Number(input?.bodySizeHalfPt) || DEFAULT_FORMAT_PROFILE.bodySizeHalfPt,
    bodyLineExactPt: Number(input?.bodyLineExactPt) || DEFAULT_FORMAT_PROFILE.bodyLineExactPt,
    asciiFont: (input?.asciiFont || DEFAULT_FORMAT_PROFILE.asciiFont).trim() || DEFAULT_FORMAT_PROFILE.asciiFont,
    pageNumFont: (input?.pageNumFont || DEFAULT_FORMAT_PROFILE.pageNumFont).trim() || DEFAULT_FORMAT_PROFILE.pageNumFont,
    pageNumSizeHalfPt: Number(input?.pageNumSizeHalfPt) || DEFAULT_FORMAT_PROFILE.pageNumSizeHalfPt,
  };
}

export function loadPresetStore(): PresetStoreData {
  const standard = buildStandardPreset();
  const fp = getStorePath();
  if (!fs.existsSync(fp)) {
    return { defaultPresetId: STANDARD_PRESET_ID, presets: [standard] };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(fp, 'utf-8')) as Partial<PresetStoreData>;
    const customList = Array.isArray(raw.presets)
      ? raw.presets
          .filter((p) => p && typeof p.id === 'string' && p.id !== STANDARD_PRESET_ID)
          .map((p) => ({
            id: p.id,
            name: (p.name || '未命名预设').trim(),
            readonly: false,
            updatedAt: p.updatedAt || new Date().toISOString().slice(0, 10),
            profile: sanitizeProfile(p.profile),
          }))
      : [];
    const presets = [standard, ...customList];
    const defaultPresetId = presets.some((p) => p.id === raw.defaultPresetId)
      ? (raw.defaultPresetId as string)
      : STANDARD_PRESET_ID;
    return { defaultPresetId, presets };
  } catch {
    return { defaultPresetId: STANDARD_PRESET_ID, presets: [standard] };
  }
}

function writePresetStore(data: PresetStoreData): void {
  const fp = getStorePath();
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.writeFileSync(fp, JSON.stringify(data, null, 2), 'utf-8');
}

export function saveCustomPreset(payload: {
  id?: string;
  name: string;
  profile: Partial<FormatProfile>;
  setAsDefault?: boolean;
}): PresetStoreData {
  const store = loadPresetStore();
  const trimmedName = payload.name.trim();
  if (!trimmedName) {
    throw new Error('预设名称不能为空');
  }
  const today = new Date().toISOString().slice(0, 10);
  const cleanProfile = sanitizeProfile(payload.profile);

  let targetId = payload.id;
  if (!targetId || targetId === STANDARD_PRESET_ID) {
    targetId = `custom-${Date.now()}`;
    store.presets.push({
      id: targetId,
      name: trimmedName,
      readonly: false,
      updatedAt: today,
      profile: cleanProfile,
    });
  } else {
    const idx = store.presets.findIndex((p) => p.id === targetId);
    if (idx === -1) {
      store.presets.push({
        id: targetId,
        name: trimmedName,
        readonly: false,
        updatedAt: today,
        profile: cleanProfile,
      });
    } else {
      store.presets[idx] = {
        id: targetId,
        name: trimmedName,
        readonly: false,
        updatedAt: today,
        profile: cleanProfile,
      };
    }
  }

  if (payload.setAsDefault) {
    store.defaultPresetId = targetId;
  }
  writePresetStore(store);
  return store;
}

export function deleteCustomPreset(id: string): PresetStoreData {
  if (id === STANDARD_PRESET_ID) {
    throw new Error('内置标准公文预设不可删除');
  }
  const store = loadPresetStore();
  store.presets = store.presets.filter((p) => p.id !== id);
  if (store.defaultPresetId === id) {
    store.defaultPresetId = STANDARD_PRESET_ID;
  }
  writePresetStore(store);
  return store;
}

export function setDefaultPreset(id: string): PresetStoreData {
  const store = loadPresetStore();
  if (!store.presets.some((p) => p.id === id)) {
    throw new Error('目标预设不存在');
  }
  store.defaultPresetId = id;
  writePresetStore(store);
  return store;
}

export function getActivePreset(presetId?: string): FormatPreset {
  const store = loadPresetStore();
  const targetId = presetId || store.defaultPresetId;
  return store.presets.find((p) => p.id === targetId) || store.presets[0];
}

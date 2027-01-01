import React, { useEffect, useMemo, useState } from 'react';
import {
  CHINESE_FONT_SIZE_OPTIONS,
  COMMON_FONT_OPTIONS,
  DEFAULT_FORMAT_PROFILE,
  formatHalfPtLabel,
  type FormatProfile,
} from '../engine/spec';
import type {
  ConvertResult,
  FontCheckResult,
  FormatPreset,
  PresetStoreData,
  ScanReport,
} from '../engine/types';

declare global {
  interface Window {
    gongwenApi: {
      platform?: string;
      getPathForFile?: (file: File) => string;
      pickFiles: () => Promise<string[]>;
      preScan: (filePath: string) => Promise<ScanReport>;
      convert: (
        filePath: string,
        mode: 'format-only' | 'autocorrect',
        presetId?: string
      ) => Promise<ConvertResult>;
      openFolder: (filePath: string) => Promise<void>;
      openExternalUrl: (url: string) => Promise<void>;
      listPresets: () => Promise<PresetStoreData>;
      savePreset: (payload: {
        id?: string;
        name: string;
        profile: Partial<FormatProfile>;
        setAsDefault?: boolean;
      }) => Promise<PresetStoreData>;
      deletePreset: (id: string) => Promise<PresetStoreData>;
      setDefaultPreset: (id: string) => Promise<PresetStoreData>;
      checkFonts: (fontNames: string[]) => Promise<FontCheckResult>;
      loadFontsTemporary: (filePaths: string[]) => Promise<{
        ok: boolean;
        mode: 'temporary' | 'system';
        loadedFiles: string[];
        message: string;
      }>;
      installFontsSystem: (filePaths: string[]) => Promise<{
        ok: boolean;
        mode: 'temporary' | 'system';
        loadedFiles: string[];
        message: string;
      }>;
      openExternalFontsDir: () => Promise<string>;
    };
  }
}

interface PendingChoice {
  filePath: string;
  fileName: string;
  scan: ScanReport;
}

const CORE_FONTS = ['方正小标宋简体', '仿宋_GB2312', '楷体_GB2312'];

const FALLBACK_STORE: PresetStoreData = {
  defaultPresetId: 'standard-gb',
  presets: [
    {
      id: 'standard-gb',
      name: '标准公文（国标默认）',
      readonly: true,
      updatedAt: '2026-12-31',
      profile: { ...DEFAULT_FORMAT_PROFILE },
    },
  ],
};

function BrandPebbleIcon({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <path
        d="M60 6 C98 6, 114 22, 114 60 C114 98, 98 114, 60 114 C22 114, 6 98, 6 60 C6 22, 22 6, 60 6 Z"
        fill="#E04E44"
      />
      <path
        d="M37 26 H64 C66.2 26 68.3 26.9 69.9 28.4 L85.6 44.1 C87.1 45.7 88 47.8 88 50 V87 C88 91.4 84.4 95 80 95 H37 C32.6 95 29 91.4 29 87 V34 C29 29.6 32.6 26 37 26 Z"
        fill="#FFFFFF"
      />
      <rect x="40" y="57" width="35" height="6.8" rx="3.4" fill="#E04E44" />
      <rect x="40" y="71" width="24" height="6.8" rx="3.4" fill="#E04E44" />
    </svg>
  );
}

function collectRequiredFonts(profile: FormatProfile): string[] {
  const list = [
    ...CORE_FONTS,
    profile.titleFont,
    profile.level1Font,
    profile.level2Font,
    profile.level3Font,
    profile.level4Font,
    profile.bodyFont,
    profile.asciiFont,
    profile.pageNumFont,
  ];
  return Array.from(new Set(list.map((s) => s.trim()).filter(Boolean)));
}

function extractFileName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() || filePath;
}

export default function App() {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingChoice, setPendingChoice] = useState<PendingChoice | null>(null);
  const [results, setResults] = useState<ConvertResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  // 预设管理状态
  const [presetStore, setPresetStore] = useState<PresetStoreData>(FALLBACK_STORE);
  const [showPresetDrawer, setShowPresetDrawer] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('standard-gb');
  const [draftName, setDraftName] = useState('');
  const [draftProfile, setDraftProfile] = useState<FormatProfile>({ ...DEFAULT_FORMAT_PROFILE });
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  // 字体检测与加载状态
  const [fontCheck, setFontCheck] = useState<FontCheckResult | null>(null);
  const [fontLoading, setFontLoading] = useState(false);
  const [fontNotice, setFontNotice] = useState<string | null>(null);
  const [showFontModal, setShowFontModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  // .wps / .doc 手动转 .docx 教程弹窗（遵循 P2 选项 4A）
  const [showLegacyGuide, setShowLegacyGuide] = useState(false);
  const [legacyFiles, setLegacyFiles] = useState<string[]>([]);

  const activePreset: FormatPreset = useMemo(() => {
    return (
      presetStore.presets.find((p) => p.id === presetStore.defaultPresetId) ||
      presetStore.presets[0] ||
      FALLBACK_STORE.presets[0]
    );
  }, [presetStore]);

  const selectedPreset: FormatPreset | undefined = useMemo(() => {
    return presetStore.presets.find((p) => p.id === selectedPresetId);
  }, [presetStore, selectedPresetId]);

  const missingFontItems = useMemo(() => {
    return (fontCheck?.items || []).filter((item) => !item.installed);
  }, [fontCheck]);

  const loadableLocalFontPaths = useMemo(() => {
    return missingFontItems
      .filter((item) => (item.source === 'bundled' || item.source === 'external') && item.localFilePath)
      .map((item) => item.localFilePath as string);
  }, [missingFontItems]);

  const refreshFontStatus = async (profile: FormatProfile) => {
    try {
      const fonts = collectRequiredFonts(profile);
      const res = await window.gongwenApi.checkFonts(fonts);
      setFontCheck(res);
    } catch {
      // 忽略启动阶段非关键字体检测错误
    }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const store = await window.gongwenApi.listPresets();
        if (!mounted) return;
        setPresetStore(store);
        setSelectedPresetId(store.defaultPresetId);
        const active =
          store.presets.find((p) => p.id === store.defaultPresetId) || store.presets[0];
        if (active) {
          setDraftName(active.name);
          setDraftProfile({ ...active.profile });
          await refreshFontStatus(active.profile);
        }
      } catch {
        // fallback store already set
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const openPresetDrawer = () => {
    setPresetNotice(null);
    setIsCreatingNew(false);
    setSelectedPresetId(activePreset.id);
    setDraftName(activePreset.name);
    setDraftProfile({ ...activePreset.profile });
    setShowPresetDrawer(true);
  };

  const selectPresetInDrawer = (preset: FormatPreset) => {
    setPresetNotice(null);
    setIsCreatingNew(false);
    setSelectedPresetId(preset.id);
    setDraftName(preset.name);
    setDraftProfile({ ...preset.profile });
  };

  const startDuplicatePreset = (baseProfile: FormatProfile, suggestedName: string) => {
    setPresetNotice(null);
    setIsCreatingNew(true);
    setSelectedPresetId('');
    setDraftName(suggestedName);
    setDraftProfile({ ...baseProfile });
  };

  const handleSavePreset = async (setAsDefault: boolean) => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      setPresetNotice('请输入预设名称');
      return;
    }
    try {
      const targetId = isCreatingNew || selectedPreset?.readonly ? undefined : selectedPreset?.id;
      const updated = await window.gongwenApi.savePreset({
        id: targetId,
        name: trimmed,
        profile: draftProfile,
        setAsDefault,
      });
      setPresetStore(updated);
      const saved =
        updated.presets.find((p) => (targetId ? p.id === targetId : p.name === trimmed)) ||
        updated.presets[updated.presets.length - 1];
      setIsCreatingNew(false);
      if (saved) {
        setSelectedPresetId(saved.id);
        setDraftName(saved.name);
        setDraftProfile({ ...saved.profile });
      }
      const nowActive =
        updated.presets.find((p) => p.id === updated.defaultPresetId) || updated.presets[0];
      if (nowActive) {
        await refreshFontStatus(nowActive.profile);
      }
      setPresetNotice(setAsDefault ? '已保存并设为常用预设' : '预设已保存');
    } catch (err) {
      setPresetNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSetDefaultPreset = async (id: string) => {
    try {
      const updated = await window.gongwenApi.setDefaultPreset(id);
      setPresetStore(updated);
      const nowActive = updated.presets.find((p) => p.id === updated.defaultPresetId);
      if (nowActive) {
        await refreshFontStatus(nowActive.profile);
      }
      setPresetNotice('已切换为常用预设（主页拖放将自动套用）');
    } catch (err) {
      setPresetNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeletePreset = async (id: string) => {
    try {
      const updated = await window.gongwenApi.deletePreset(id);
      setPresetStore(updated);
      const fallback =
        updated.presets.find((p) => p.id === updated.defaultPresetId) || updated.presets[0];
      if (fallback) {
        setSelectedPresetId(fallback.id);
        setDraftName(fallback.name);
        setDraftProfile({ ...fallback.profile });
        await refreshFontStatus(fallback.profile);
      }
      setPresetNotice('已删除自定义预设');
    } catch (err) {
      setPresetNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLoadFonts = async (mode: 'temporary' | 'system') => {
    if (loadableLocalFontPaths.length === 0) return;
    setFontLoading(true);
    setFontNotice(null);
    try {
      const res =
        mode === 'temporary'
          ? await window.gongwenApi.loadFontsTemporary(loadableLocalFontPaths)
          : await window.gongwenApi.installFontsSystem(loadableLocalFontPaths);
      setFontNotice(res.message);
      await refreshFontStatus(activePreset.profile);
    } catch (err) {
      setFontNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setFontLoading(false);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      setCopiedUrl(null);
    }
  };

  const processFilePaths = async (rawPaths: string[]) => {
    if (!rawPaths || rawPaths.length === 0) return;
    setError(null);

    const legacy: string[] = [];
    const docxPaths: string[] = [];
    const unsupported: string[] = [];

    for (const fp of rawPaths) {
      const lower = fp.toLowerCase();
      if (lower.endsWith('.docx')) {
        docxPaths.push(fp);
      } else if (lower.endsWith('.wps') || lower.endsWith('.doc')) {
        legacy.push(extractFileName(fp));
      } else {
        unsupported.push(extractFileName(fp));
      }
    }

    if (legacy.length > 0) {
      setLegacyFiles(legacy);
      setShowLegacyGuide(true);
    }

    if (docxPaths.length === 0) {
      if (legacy.length === 0 && unsupported.length > 0) {
        setError(`不支持的文件格式：${unsupported.join('、')}（请拖入 .docx 文档）`);
      }
      return;
    }

    setBusy(true);
    try {
      for (const filePath of docxPaths) {
        const scan = await window.gongwenApi.preScan(filePath);
        if (scan.hasTextFlaws && docxPaths.length === 1) {
          setPendingChoice({
            filePath,
            fileName: extractFileName(filePath),
            scan,
          });
          setBusy(false);
          return;
        }
        const res = await window.gongwenApi.convert(filePath, 'format-only', activePreset.id);
        setResults((prev) => [res, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDropFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const paths: string[] = [];
    for (const f of Array.from(files)) {
      const fp =
        (window.gongwenApi.getPathForFile ? window.gongwenApi.getPathForFile(f) : '') ||
        (f as File & { path?: string }).path;
      if (fp) paths.push(fp);
    }
    await processFilePaths(paths);
  };

  const handleClickPickFiles = async () => {
    if (busy) return;
    try {
      const paths = await window.gongwenApi.pickFiles();
      await processFilePaths(paths);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const confirmChoice = async (mode: 'format-only' | 'autocorrect') => {
    if (!pendingChoice) return;
    const target = pendingChoice;
    setPendingChoice(null);
    setBusy(true);
    try {
      const res = await window.gongwenApi.convert(target.filePath, mode, activePreset.id);
      setResults((prev) => [res, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const isEditingReadonly = !isCreatingNew && Boolean(selectedPreset?.readonly);

  return (
    <div className="min-h-screen flex flex-col p-6 gap-4 bg-slate-50">
      {/* 顶部栏：品牌图标 + 名称 + 次级抽屉入口 + 离线引擎徽章 */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BrandPebbleIcon className="w-10 h-10 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-slate-900">公文转换</h1>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600 font-medium">
                离线引擎
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              当前常用预设：<span className="text-slate-700 font-medium">{activePreset.name}</span> · A4 22行×28字 · 不覆写原件
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              setFontNotice(null);
              setShowFontModal(true);
              refreshFontStatus(activePreset.profile);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors flex items-center gap-1.5 ${
              missingFontItems.length > 0
                ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100/80'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                missingFontItems.length > 0 ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            {missingFontItems.length > 0 ? `缺 ${missingFontItems.length} 款字体` : '字体就绪'}
          </button>

          <button
            onClick={openPresetDrawer}
            className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors"
          >
            格式详情与预设
          </button>
        </div>
      </header>

      {/* 缺字轻提醒条（仅在检测到本机缺失字体时出现，保持主页极简） */}
      {missingFontItems.length > 0 && (
        <div className="rounded-xl bg-amber-50/90 border border-amber-200 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-900">
          <div className="truncate">
            本机缺少 <span className="font-semibold">{missingFontItems.map((i) => i.fontName).join('、')}</span>
            {loadableLocalFontPaths.length > 0
              ? `（已就绪 ${loadableLocalFontPaths.length} 款，可免管理员一键临时加载）`
              : '（可查看直接下载链接）'}
          </div>
          <button
            onClick={() => {
              setFontNotice(null);
              setShowFontModal(true);
            }}
            className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium"
          >
            一键处理
          </button>
        </div>
      )}

      {/* P1：零配置极简拖放主区 */}
      <div
        onClick={handleClickPickFiles}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleDropFiles(e.dataTransfer.files);
        }}
        className={`flex-1 min-h-[210px] rounded-2xl border-2 border-dashed cursor-pointer transition-all flex flex-col items-center justify-center text-center p-6 ${
          dragging
            ? 'border-[#E04E44] bg-red-50/50'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <BrandPebbleIcon className="w-14 h-14 mb-3 drop-shadow-sm" />
        <p className="text-sm font-semibold text-slate-800">
          {busy ? '正在后台独立引擎转换中...' : '将 .docx 文档拖入此处，或点击选择文件'}
        </p>
        <p className="text-xs text-slate-400 mt-1.5">
          自动按「{activePreset.name}」一键输出 · 含批注/文本框/复杂表格自动双轨兜底并附差异说明
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setLegacyFiles([]);
            setShowLegacyGuide(true);
          }}
          className="mt-4 text-[11px] text-slate-500 hover:text-slate-800 underline underline-offset-4"
        >
          手头是 .wps 或 .doc 文件？查看手动转为 .docx 教程
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* 结果与 P5 双轨差异透明卡片 */}
      {results.length > 0 && (
        <div className="space-y-2.5 max-h-48 overflow-y-auto">
          {results.map((r, i) => (
            <div key={i} className="bg-white rounded-xl border border-slate-200 p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium text-slate-800 truncate">
                  {r.isDualTrack ? '【双轨兜底】' : '【单轨洁净】'}
                  {extractFileName(r.outputs.cleanDocx)}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {r.presetName && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-500">
                      {r.presetName}
                    </span>
                  )}
                  <span className="text-slate-400">{r.durationMs}ms</span>
                  <button
                    onClick={() => window.gongwenApi.openFolder(r.outputs.cleanDocx)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium"
                  >
                    打开位置
                  </button>
                </div>
              </div>
              {r.isDualTrack && r.diffs.length > 0 && (
                <div className="bg-amber-50/80 border border-amber-200/80 rounded-lg p-2.5 space-y-1 text-[11px] text-amber-900">
                  <div className="font-medium">
                    已同时生成【洁净重建版】、【原位保留版】与【版本差异说明】：
                  </div>
                  {r.diffs.map((d, di) => (
                    <div key={di}>
                      · {d.category}：{d.advice}
                    </div>
                  ))}
                </div>
              )}
              {r.outputs.changeLogDocx && (
                <div className="text-[11px] text-indigo-700">
                  已同步生成可审计改动清单副本（记录 {r.changes.length} 处字符级变动）
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* P3：全局唯一一次二选一浮层 */}
      {pendingChoice && (
        <div className="fixed inset-0 bg-slate-900/35 flex items-center justify-center p-6 z-50">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                检测到 {pendingChoice.scan.textFlaws.length} 处文本规范瑕疵
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                文件《{pendingChoice.fileName}》含日期虚位、非标序数标点或超长标题。为保证公文零静默篡改，请选择处理方式：
              </p>
            </div>
            <ul className="max-h-32 overflow-y-auto space-y-1.5 text-xs bg-slate-50 rounded-xl p-3 text-slate-600">
              {pendingChoice.scan.textFlaws.slice(0, 5).map((f, idx) => (
                <li key={idx}>
                  · 第 {f.paragraphIndex + 1} 段：{f.description}
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                onClick={() => confirmChoice('format-only')}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                仅洗格式（绝不动字）
              </button>
              <button
                onClick={() => confirmChoice('autocorrect')}
                className="px-3 py-2.5 rounded-xl bg-slate-900 text-xs font-medium text-white hover:bg-slate-800"
              >
                自动纠偏 + 改动清单副本
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 需求 3：格式详情与自定义预设抽屉 */}
      {showPresetDrawer && (
        <div className="fixed inset-0 bg-slate-900/35 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">格式详情与预设管理</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  透明查看各结构字体、字号与固定行距；可复制新建自定义预设并设为常用
                </p>
              </div>
              <button
                onClick={() => setShowPresetDrawer(false)}
                className="px-2.5 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100"
              >
                关闭
              </button>
            </div>

            <div className="flex-1 flex min-h-0 overflow-hidden">
              {/* 左侧预设列表 */}
              <div className="w-52 border-r border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2 overflow-y-auto shrink-0">
                <button
                  onClick={() =>
                    startDuplicatePreset(
                      draftProfile,
                      `自定义预设 ${presetStore.presets.length}`
                    )
                  }
                  className="w-full py-2 px-3 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                >
                  + 新建自定义预设
                </button>
                <div className="space-y-1 mt-1">
                  {presetStore.presets.map((preset) => {
                    const isSelected = !isCreatingNew && selectedPresetId === preset.id;
                    const isDefault = presetStore.defaultPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        onClick={() => selectPresetInDrawer(preset)}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors border ${
                          isSelected
                            ? 'bg-white border-slate-300 shadow-sm text-slate-900 font-medium'
                            : 'border-transparent text-slate-600 hover:bg-white/70'
                        }`}
                      >
                        <div className="truncate">{preset.name}</div>
                        <div className="flex items-center gap-1.5 mt-1">
                          {isDefault && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-50 text-[#E04E44] font-medium">
                              常用
                            </span>
                          )}
                          {preset.readonly && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600">
                              国标只读
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 右侧参数详情与编辑区 */}
              <div className="flex-1 p-4 overflow-y-auto space-y-4">
                <datalist id="gw-font-options">
                  {COMMON_FONT_OPTIONS.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>

                {/* 预设名称与操作 */}
                <div className="flex items-end justify-between gap-3">
                  <div className="flex-1">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      预设名称
                    </label>
                    <input
                      type="text"
                      value={draftName}
                      disabled={isEditingReadonly}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="例如：本院汇报常用版"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-slate-400"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isEditingReadonly ? (
                      <>
                        {selectedPreset && presetStore.defaultPresetId !== selectedPreset.id && (
                          <button
                            onClick={() => handleSetDefaultPreset(selectedPreset.id)}
                            className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                          >
                            设为常用
                          </button>
                        )}
                        <button
                          onClick={() =>
                            startDuplicatePreset(
                              draftProfile,
                              `我的自定义预设 ${presetStore.presets.length}`
                            )
                          }
                          className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          复制并自定义
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => handleSavePreset(false)}
                          className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          保存预设
                        </button>
                        <button
                          onClick={() => handleSavePreset(true)}
                          className="px-3 py-1.5 rounded-xl bg-[#E04E44] text-white text-xs font-medium hover:bg-[#cc4138]"
                        >
                          保存并设为常用
                        </button>
                        {!isCreatingNew && selectedPreset && !selectedPreset.readonly && (
                          <button
                            onClick={() => handleDeletePreset(selectedPreset.id)}
                            className="px-2.5 py-1.5 rounded-xl text-xs text-rose-600 hover:bg-rose-50"
                          >
                            删除
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* 版心与网格硬规范概览 */}
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-[11px] text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                  <span>页面：A4 (210×297mm)</span>
                  <span>天头 37mm · 订口 28mm</span>
                  <span>版心：156×225mm (22行×28字)</span>
                  <span>正文首行缩进 2 字 · 成文日期右空 4 字</span>
                </div>

                {/* 各部分字体、字号与行距配置明细表 */}
                <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px]">
                        <th className="text-left font-medium px-3 py-2 w-28">文档部位</th>
                        <th className="text-left font-medium px-3 py-2">使用字体</th>
                        <th className="text-left font-medium px-3 py-2 w-32">字号</th>
                        <th className="text-left font-medium px-3 py-2 w-36">行距 / 排版规则</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {/* 标题 */}
                      <tr>
                        <td className="px-3 py-2 font-medium text-slate-700">公文标题</td>
                        <td className="px-3 py-2">
                          <input
                            list="gw-font-options"
                            disabled={isEditingReadonly}
                            value={draftProfile.titleFont}
                            onChange={(e) =>
                              setDraftProfile({ ...draftProfile, titleFont: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={isEditingReadonly}
                            value={draftProfile.titleSizeHalfPt}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                titleSizeHalfPt: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          >
                            {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                              <option key={opt.halfPt} value={opt.halfPt}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-slate-500">固定</span>
                            <input
                              type="number"
                              min={16}
                              max={60}
                              disabled={isEditingReadonly}
                              value={draftProfile.titleLineExactPt}
                              onChange={(e) =>
                                setDraftProfile({
                                  ...draftProfile,
                                  titleLineExactPt: Number(e.target.value) || 36,
                                })
                              }
                              className="w-14 px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                            />
                            <span className="text-[11px] text-slate-500">pt</span>
                          </div>
                        </td>
                      </tr>

                      {/* 一级标题 */}
                      <tr>
                        <td className="px-3 py-2 font-medium text-slate-700">一级标题（一、）</td>
                        <td className="px-3 py-2">
                          <input
                            list="gw-font-options"
                            disabled={isEditingReadonly}
                            value={draftProfile.level1Font}
                            onChange={(e) =>
                              setDraftProfile({ ...draftProfile, level1Font: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={isEditingReadonly}
                            value={draftProfile.level1SizeHalfPt}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                level1SizeHalfPt: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          >
                            {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                              <option key={opt.halfPt} value={opt.halfPt}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">随正文行距</td>
                      </tr>

                      {/* 二级标题 */}
                      <tr>
                        <td className="px-3 py-2 font-medium text-slate-700">二级标题（（一））</td>
                        <td className="px-3 py-2">
                          <input
                            list="gw-font-options"
                            disabled={isEditingReadonly}
                            value={draftProfile.level2Font}
                            onChange={(e) =>
                              setDraftProfile({ ...draftProfile, level2Font: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={isEditingReadonly}
                            value={draftProfile.level2SizeHalfPt}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                level2SizeHalfPt: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          >
                            {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                              <option key={opt.halfPt} value={opt.halfPt}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">同行正文切回正文</td>
                      </tr>

                      {/* 三级标题 */}
                      <tr>
                        <td className="px-3 py-2 font-medium text-slate-700">三级标题（1.）</td>
                        <td className="px-3 py-2">
                          <input
                            list="gw-font-options"
                            disabled={isEditingReadonly}
                            value={draftProfile.level3Font}
                            onChange={(e) =>
                              setDraftProfile({ ...draftProfile, level3Font: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={isEditingReadonly}
                            value={draftProfile.level3SizeHalfPt}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                level3SizeHalfPt: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          >
                            {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                              <option key={opt.halfPt} value={opt.halfPt}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">随正文行距</td>
                      </tr>

                      {/* 四级标题 */}
                      <tr>
                        <td className="px-3 py-2 font-medium text-slate-700">四级标题（（1））</td>
                        <td className="px-3 py-2">
                          <input
                            list="gw-font-options"
                            disabled={isEditingReadonly}
                            value={draftProfile.level4Font}
                            onChange={(e) =>
                              setDraftProfile({ ...draftProfile, level4Font: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={isEditingReadonly}
                            value={draftProfile.level4SizeHalfPt}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                level4SizeHalfPt: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          >
                            {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                              <option key={opt.halfPt} value={opt.halfPt}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">随正文行距</td>
                      </tr>

                      {/* 正文 */}
                      <tr>
                        <td className="px-3 py-2 font-medium text-slate-700">正文段落</td>
                        <td className="px-3 py-2">
                          <input
                            list="gw-font-options"
                            disabled={isEditingReadonly}
                            value={draftProfile.bodyFont}
                            onChange={(e) =>
                              setDraftProfile({ ...draftProfile, bodyFont: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={isEditingReadonly}
                            value={draftProfile.bodySizeHalfPt}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                bodySizeHalfPt: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          >
                            {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                              <option key={opt.halfPt} value={opt.halfPt}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-slate-500">固定</span>
                            <input
                              type="number"
                              min={14}
                              max={50}
                              disabled={isEditingReadonly}
                              value={draftProfile.bodyLineExactPt}
                              onChange={(e) =>
                                setDraftProfile({
                                  ...draftProfile,
                                  bodyLineExactPt: Number(e.target.value) || 28,
                                })
                              }
                              className="w-14 px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                            />
                            <span className="text-[11px] text-slate-500">pt</span>
                          </div>
                        </td>
                      </tr>

                      {/* 数字/西文 */}
                      <tr>
                        <td className="px-3 py-2 font-medium text-slate-700">数字与西文</td>
                        <td className="px-3 py-2">
                          <input
                            list="gw-font-options"
                            disabled={isEditingReadonly}
                            value={draftProfile.asciiFont}
                            onChange={(e) =>
                              setDraftProfile({ ...draftProfile, asciiFont: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">
                          随所在段（{formatHalfPtLabel(draftProfile.bodySizeHalfPt)}）
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">半角自动拆分</td>
                      </tr>

                      {/* 页码 */}
                      <tr>
                        <td className="px-3 py-2 font-medium text-slate-700">奇偶页码</td>
                        <td className="px-3 py-2">
                          <input
                            list="gw-font-options"
                            disabled={isEditingReadonly}
                            value={draftProfile.pageNumFont}
                            onChange={(e) =>
                              setDraftProfile({ ...draftProfile, pageNumFont: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={isEditingReadonly}
                            value={draftProfile.pageNumSizeHalfPt}
                            onChange={(e) =>
                              setDraftProfile({
                                ...draftProfile,
                                pageNumSizeHalfPt: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs disabled:bg-slate-50"
                          >
                            {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                              <option key={opt.halfPt} value={opt.halfPt}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">单右双左 · 一字线</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {presetNotice && (
                  <div className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs text-slate-700">
                    {presetNotice}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
              <span>提示：点击「设为常用」后，回到主页直接拖放文档即按该预设自动转换。</span>
              <button
                onClick={() => {
                  setShowPresetDrawer(false);
                  setShowFontModal(true);
                  refreshFontStatus(draftProfile);
                }}
                className="text-slate-700 font-medium hover:underline"
              >
                检测该预设所需字体 →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 需求 1：内置字体 + 外置 fonts/ + 缺字直链 + 双模式加载弹窗 */}
      {showFontModal && (
        <div className="fixed inset-0 bg-slate-900/35 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">公文字体检测与按需加载</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  自动检测当前预设所需字体；内置及外置字体支持免管理员临时加载或永久安装
                </p>
              </div>
              <button
                onClick={() => setShowFontModal(false)}
                className="px-2.5 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100"
              >
                关闭
              </button>
            </div>

            <div className="flex-1 p-5 overflow-y-auto space-y-4">
              <div className="space-y-2">
                {(fontCheck?.items || []).map((item) => (
                  <div
                    key={item.fontName}
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800">{item.fontName}</div>
                      {item.source === 'missing' && item.downloadUrl && (
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {item.downloadLabel}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.installed ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium">
                          系统已安装
                        </span>
                      ) : item.source === 'bundled' ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-medium">
                          软件已内置 · 待加载
                        </span>
                      ) : item.source === 'external' ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-medium">
                          外置 fonts/ 已就绪
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-medium">
                            本机缺失
                          </span>
                          {item.downloadUrl && (
                            <>
                              <button
                                onClick={() => window.gongwenApi.openExternalUrl(item.downloadUrl!)}
                                className="px-2 py-1 rounded-lg bg-slate-900 text-white text-[11px] hover:bg-slate-800"
                              >
                                直接下载
                              </button>
                              <button
                                onClick={() => handleCopyUrl(item.downloadUrl!)}
                                className="px-2 py-1 rounded-lg border border-slate-200 text-slate-600 text-[11px] hover:bg-slate-50"
                              >
                                {copiedUrl === item.downloadUrl ? '已复制' : '复制链接'}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* 两种按需加载按钮 */}
              {loadableLocalFontPaths.length > 0 && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                  <div className="text-xs font-medium text-slate-800">
                    检测到 {loadableLocalFontPaths.length} 款本机缺失但本地已就绪的字体，请选择加载方式：
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      disabled={fontLoading}
                      onClick={() => handleLoadFonts('temporary')}
                      className="px-3 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 text-left"
                    >
                      <div>
                        {window.gongwenApi.platform === 'linux'
                          ? '免密码安装到当前用户（推荐）'
                          : '免管理员临时加载（推荐）'}
                      </div>
                      <div className="text-[10px] text-slate-300 font-normal mt-0.5">
                        {window.gongwenApi.platform === 'linux'
                          ? '无需 root 密码 · 写入 ~/.local/share/fonts · 重启永久保留'
                          : '零 UAC 弹窗 · 本次开机有效 · 重启自动还原'}
                      </div>
                    </button>
                    <button
                      disabled={fontLoading}
                      onClick={() => handleLoadFonts('system')}
                      className="px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 text-left"
                    >
                      <div>
                        {window.gongwenApi.platform === 'linux'
                          ? '全局安装到系统目录（所有账户）'
                          : '永久安装到系统字体库'}
                      </div>
                      <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                        {window.gongwenApi.platform === 'linux'
                          ? '需输入一次管理员密码 · 写入 /usr/local/share/fonts'
                          : '需点一次管理员授权 · 重启永久保留'}
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {fontNotice && (
                <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 text-xs text-indigo-800">
                  {fontNotice}
                </div>
              )}

              <div className="text-[11px] text-slate-500 space-y-1">
                <div>
                  · 下载其他缺失字体后，可直接把 `.ttf`/`.otf` 放进同级外置{' '}
                  <span className="font-mono text-slate-700">fonts/</span> 文件夹，点「重新检测」即可按需加载。
                </div>
                <div>· 加载或安装完成后，若 WPS 在这之前已打开，请关闭 WPS 后重开文档即可生效。</div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <button
                onClick={() => window.gongwenApi.openExternalFontsDir()}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-100"
              >
                打开外置 fonts 文件夹
              </button>
              <button
                disabled={fontLoading}
                onClick={() => refreshFontStatus(activePreset.profile)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                重新检测
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 需求 4（选项 4A）：.wps / .doc 手动转换为 .docx 教程弹窗 */}
      {showLegacyGuide && (
        <div className="fixed inset-0 bg-slate-900/35 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  如何将 .wps / .doc 文件转换为 .docx？
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  为保持离线毫秒级运行、避免调用 WPS 后台进程导致卡死，请先在 WPS 中 10 秒另存为 .docx 再拖入转换。
                </p>
              </div>
              <button
                onClick={() => setShowLegacyGuide(false)}
                className="px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 shrink-0"
              >
                关闭
              </button>
            </div>

            {legacyFiles.length > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900">
                已跳过旧格式文件：<span className="font-medium">{legacyFiles.join('、')}</span>
              </div>
            )}

            <div className="space-y-2.5 text-xs text-slate-700">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
                <div className="font-semibold text-slate-900">单文件转换（3 步，约 5 秒）</div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-600">
                  <li>用 WPS 或 Word 双击打开原来的 <span className="font-mono">.wps</span> / <span className="font-mono">.doc</span> 文档。</li>
                  <li>按快捷键 <span className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono text-[11px]">F12</span>（或点击左上角「文件 → 另存为」）。</li>
                  <li>在「文件类型」下拉框中选择 <span className="font-semibold text-slate-800">Word 文档 (*.docx)</span> 保存，再把新文件拖进本软件即可。</li>
                </ol>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
                <div className="font-semibold text-slate-900">多文件批量转换技巧（WPS 内置）</div>
                <p className="text-slate-600 leading-relaxed">
                  打开 WPS 顶部菜单「工具 / 应用 → 文件格式转换 / 批量转换」或使用「另存为」将多个旧文档统一转为 <span className="font-mono">.docx</span> 后，支持一次性全选拖入本软件批量洗版。
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setShowLegacyGuide(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                我知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

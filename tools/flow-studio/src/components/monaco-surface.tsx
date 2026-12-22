import type * as MonacoNs from "monaco-editor";
import { useEffect, useRef, useState } from "react";
import type { CheckDiagnostic } from "../../shared/snapshot.ts";

export type EditorLanguage = "typescript" | "javascript" | "tla";

export interface EditorFileDocument {
  path: string;
  content: string;
  language: EditorLanguage;
  readOnly?: boolean;
}

export interface EditorSurfaceProps {
  activePath: string;
  value: string;
  language: EditorLanguage;
  readOnly?: boolean;
  files: EditorFileDocument[];
  diagnostics: CheckDiagnostic[];
  theme?: "dark" | "light";
  onChange: (nextValue: string) => void;
  onSave?: () => void;
  onRunCheck?: () => void;
}

const MARKER_OWNER = "kora-flow-studio";

function toModelUri(monaco: typeof MonacoNs, filePath: string): MonacoNs.Uri {
  const clean = filePath.replace(/^\/+/, "");
  return monaco.Uri.parse(`file:///${clean}`);
}

function detectDocumentTheme(): "dark" | "light" {
  if (typeof document === "undefined") {
    return "dark";
  }
  const attr = document.documentElement.getAttribute("data-theme");
  return attr === "light" ? "light" : "dark";
}

function canBootMonaco(): boolean {
  if (typeof window === "undefined" || typeof Worker === "undefined") {
    return false;
  }
  if (typeof navigator !== "undefined" && /HappyDOM|jsdom/i.test(navigator.userAgent)) {
    return false;
  }
  return true;
}

export function MonacoSurface({
  activePath,
  value,
  language,
  readOnly = false,
  files,
  diagnostics,
  theme,
  onChange,
  onSave,
  onRunCheck,
}: EditorSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const monacoRef = useRef<typeof MonacoNs | null>(null);
  const editorRef = useRef<MonacoNs.editor.IStandaloneCodeEditor | null>(null);
  const suppressingChangeRef = useRef(false);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const onRunCheckRef = useRef(onRunCheck);
  onRunCheckRef.current = onRunCheck;

  const [ready, setReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(() => !canBootMonaco());

  const resolvedTheme = theme ?? detectDocumentTheme();
  const initialThemeRef = useRef(resolvedTheme);
  const initialReadOnlyRef = useRef(readOnly);

  // Boot Monaco once lazily in browser environments
  useEffect(() => {
    if (!canBootMonaco()) {
      setFallbackMode(true);
      return;
    }

    let cancelled = false;
    let disposeContentSub: MonacoNs.IDisposable | null = null;

    void import("../lib/monaco-loader.ts")
      .then(({ initMonacoEnvironment }) => {
        if (cancelled || !containerRef.current) {
          return;
        }
        const monaco = initMonacoEnvironment();
        monacoRef.current = monaco;

        const editor = monaco.editor.create(containerRef.current, {
          theme: initialThemeRef.current === "light" ? "kora-light" : "kora-dark",
          automaticLayout: true,
          fontFamily: '"JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, monospace',
          fontSize: 13,
          lineHeight: 20,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          renderLineHighlight: "line",
          tabSize: 2,
          insertSpaces: true,
          wordWrap: "off",
          readOnly: initialReadOnlyRef.current,
          padding: { top: 10, bottom: 12 },
          overviewRulerBorder: false,
          scrollbar: {
            verticalScrollbarSize: 8,
            horizontalScrollbarSize: 8,
          },
        });

        editorRef.current = editor;

        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
          onSaveRef.current?.();
        });
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
          onRunCheckRef.current?.();
        });

        disposeContentSub = editor.onDidChangeModelContent(() => {
          if (suppressingChangeRef.current) {
            return;
          }
          const model = editor.getModel();
          if (!model) {
            return;
          }
          onChangeRef.current(model.getValue());
        });

        setReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setFallbackMode(true);
        }
      });

    return () => {
      cancelled = true;
      disposeContentSub?.dispose();
      const editor = editorRef.current;
      editorRef.current = null;
      if (editor) {
        editor.dispose();
      }
      const monaco = monacoRef.current;
      monacoRef.current = null;
      if (monaco) {
        for (const model of monaco.editor.getModels()) {
          model.dispose();
        }
      }
      setReady(false);
    };
  }, []);

  // Sync theme
  useEffect(() => {
    const monaco = monacoRef.current;
    if (!ready || !monaco) {
      return;
    }
    monaco.editor.setTheme(resolvedTheme === "light" ? "kora-light" : "kora-dark");
  }, [ready, resolvedTheme]);

  // Sync all open model files into Monaco for multi-file TypeScript IntelliSense + active model switch
  useEffect(() => {
    const monaco = monacoRef.current;
    const editor = editorRef.current;
    if (!ready || !monaco || !editor) {
      return;
    }

    const docsByPath = new Map<string, EditorFileDocument>();
    for (const doc of files) {
      docsByPath.set(doc.path, doc);
    }
    if (!docsByPath.has(activePath)) {
      docsByPath.set(activePath, {
        path: activePath,
        content: value,
        language,
        readOnly,
      });
    }

    const desiredUris = new Set<string>();
    let activeModel: MonacoNs.editor.ITextModel | null = null;

    suppressingChangeRef.current = true;
    try {
      for (const doc of docsByPath.values()) {
        const uri = toModelUri(monaco, doc.path);
        desiredUris.add(uri.toString());
        let model = monaco.editor.getModel(uri);
        if (!model) {
          model = monaco.editor.createModel(doc.content, doc.language, uri);
        } else {
          if (model.getLanguageId() !== doc.language) {
            monaco.editor.setModelLanguage(model, doc.language);
          }
          const targetContent = doc.path === activePath ? value : doc.content;
          if (model.getValue() !== targetContent) {
            model.setValue(targetContent);
          }
        }
        if (doc.path === activePath) {
          activeModel = model;
        }
      }

      if (activeModel && editor.getModel() !== activeModel) {
        editor.setModel(activeModel);
      }
      editor.updateOptions({ readOnly });

      // Dispose models no longer belonging to the active model workspace
      for (const existingModel of monaco.editor.getModels()) {
        if (!desiredUris.has(existingModel.uri.toString()) && existingModel !== activeModel) {
          existingModel.dispose();
        }
      }
    } finally {
      suppressingChangeRef.current = false;
    }
  }, [ready, files, activePath, value, language, readOnly]);

  // Sync check diagnostics into Monaco inline markers
  useEffect(() => {
    const monaco = monacoRef.current;
    if (!ready || !monaco) {
      return;
    }

    const markersByUri = new Map<string, MonacoNs.editor.IMarkerData[]>();
    const fallbackFile = files[0]?.path ?? activePath;

    for (const diag of diagnostics) {
      const targetFile = diag.file ?? fallbackFile;
      const uriKey = toModelUri(monaco, targetFile).toString();
      const line = Math.max(1, diag.line ?? 1);
      const col = Math.max(1, diag.column ?? 1);
      const severity =
        diag.severity === "error"
          ? monaco.MarkerSeverity.Error
          : diag.severity === "warning"
            ? monaco.MarkerSeverity.Warning
            : monaco.MarkerSeverity.Info;

      const list = markersByUri.get(uriKey) ?? [];
      list.push({
        severity,
        message: diag.message,
        startLineNumber: line,
        endLineNumber: line,
        startColumn: col,
        endColumn: col + 1,
      });
      markersByUri.set(uriKey, list);
    }

    for (const model of monaco.editor.getModels()) {
      const markers = markersByUri.get(model.uri.toString()) ?? [];
      monaco.editor.setModelMarkers(model, MARKER_OWNER, markers);
    }
  }, [ready, diagnostics, files, activePath]);

  if (fallbackMode) {
    return (
      <textarea
        data-slot="monaco-fallback-editor"
        aria-label={`Code editor for ${activePath}`}
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
            event.preventDefault();
            onSave?.();
          } else if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            onRunCheck?.();
          }
        }}
        className="bg-paper text-ink h-full w-full resize-none border-0 p-3 font-mono text-[13px] leading-5"
      />
    );
  }

  return (
    <div
      ref={containerRef}
      data-slot="monaco-editor-surface"
      data-active-path={activePath}
      data-language={language}
      className="bg-paper relative h-full w-full"
    />
  );
}

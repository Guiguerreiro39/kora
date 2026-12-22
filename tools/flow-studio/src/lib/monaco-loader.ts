import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import TsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";

let initialized = false;

const TLA_KEYWORDS = [
  "MODULE",
  "EXTENDS",
  "VARIABLES",
  "VARIABLE",
  "CONSTANTS",
  "CONSTANT",
  "INIT",
  "NEXT",
  "INVARIANT",
  "INVARIANTS",
  "SPECIFICATION",
  "PROPERTY",
  "PROPERTIES",
  "CHECK_DEADLOCK",
  "ASSUME",
  "THEOREM",
  "LEMMA",
  "PROOF",
  "LOCAL",
  "INSTANCE",
  "WITH",
  "IF",
  "THEN",
  "ELSE",
  "CASE",
  "OTHER",
  "LET",
  "IN",
  "UNCHANGED",
  "EXCEPT",
  "ENABLED",
  "CHOOSE",
  "DOMAIN",
  "SUBSET",
  "UNION",
  "TRUE",
  "FALSE",
  "BOOLEAN",
  "STRING",
  "SF_",
  "WF_",
];

export function initMonacoEnvironment(): typeof monaco {
  if (initialized) {
    return monaco;
  }
  initialized = true;

  const globalSelf = self as unknown as {
    MonacoEnvironment?: {
      getWorker: (_moduleId: string, label: string) => Worker;
    };
  };

  globalSelf.MonacoEnvironment = {
    getWorker(_moduleId: string, label: string) {
      if (label === "typescript" || label === "javascript") {
        return new TsWorker();
      }
      return new EditorWorker();
    },
  };

  // Register custom Kora dark and light themes strictly from DESIGN.md tokens
  monaco.editor.defineTheme("kora-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "E8825A", fontStyle: "bold" },
      { token: "type", foreground: "F0956E" },
      { token: "comment", foreground: "8F8F8F", fontStyle: "italic" },
      { token: "string", foreground: "94543C" },
      { token: "number", foreground: "EDEDED" },
      { token: "operator", foreground: "A0A0A0" },
      { token: "delimiter", foreground: "737373" },
    ],
    colors: {
      "editor.background": "#0A0A0A",
      "editor.foreground": "#EDEDED",
      "editorLineNumber.foreground": "#8F8F8F",
      "editorLineNumber.activeForeground": "#EDEDED",
      "editor.lineHighlightBackground": "#121212",
      "editor.lineHighlightBorder": "#262626",
      "editorGutter.background": "#0A0A0A",
      "editorCursor.foreground": "#E8825A",
      "editor.selectionBackground": "#24130B",
      "editor.inactiveSelectionBackground": "#24130B99",
      "editorWidget.background": "#121212",
      "editorWidget.border": "#737373",
      "editorSuggestWidget.background": "#121212",
      "editorSuggestWidget.border": "#737373",
      "editorSuggestWidget.selectedBackground": "#24130B",
      "editorHoverWidget.background": "#121212",
      "editorHoverWidget.border": "#737373",
      "editorError.foreground": "#F97066",
      "editorWarning.foreground": "#E8825A",
      "editorIndentGuide.background1": "#262626",
      "editorIndentGuide.activeBackground1": "#737373",
      "scrollbarSlider.background": "#26262688",
      "scrollbarSlider.hoverBackground": "#73737388",
    },
  });

  monaco.editor.defineTheme("kora-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "C4460F", fontStyle: "bold" },
      { token: "type", foreground: "A83B0B" },
      { token: "comment", foreground: "6B6B6B", fontStyle: "italic" },
      { token: "string", foreground: "A83B0B" },
      { token: "number", foreground: "171717" },
      { token: "operator", foreground: "5E5E5E" },
      { token: "delimiter", foreground: "8A8A8A" },
    ],
    colors: {
      "editor.background": "#FFFFFF",
      "editor.foreground": "#171717",
      "editorLineNumber.foreground": "#6B6B6B",
      "editorLineNumber.activeForeground": "#171717",
      "editor.lineHighlightBackground": "#FAFAFA",
      "editor.lineHighlightBorder": "#E8E8E8",
      "editorGutter.background": "#FFFFFF",
      "editorCursor.foreground": "#C4460F",
      "editor.selectionBackground": "#FFF4EE",
      "editor.inactiveSelectionBackground": "#FFF4EE99",
      "editorWidget.background": "#FAFAFA",
      "editorWidget.border": "#8A8A8A",
      "editorSuggestWidget.background": "#FAFAFA",
      "editorSuggestWidget.border": "#8A8A8A",
      "editorSuggestWidget.selectedBackground": "#FFF4EE",
      "editorHoverWidget.background": "#FAFAFA",
      "editorHoverWidget.border": "#8A8A8A",
      "editorError.foreground": "#B42318",
      "editorWarning.foreground": "#C4460F",
      "editorIndentGuide.background1": "#E8E8E8",
      "editorIndentGuide.activeBackground1": "#8A8A8A",
    },
  });

  // Register custom Monarch tokenizer for TLA+ (.tla / .cfg)
  if (!monaco.languages.getLanguages().some((lang) => lang.id === "tla")) {
    monaco.languages.register({
      id: "tla",
      extensions: [".tla", ".cfg"],
      aliases: ["TLA+", "tla"],
    });

    monaco.languages.setMonarchTokensProvider("tla", {
      keywords: TLA_KEYWORDS,
      operators: [
        "/\\",
        "\\/",
        "=>",
        "<=>",
        "|->",
        "->",
        "<-",
        "==",
        "/=",
        "#",
        "<=",
        ">=",
        "<<",
        ">>",
        "..",
        "'",
        "~",
        "=",
        "<",
        ">",
        "+",
        "-",
        "*",
      ],
      tokenizer: {
        root: [
          [/\\\*.*$/, "comment"],
          [/\(\*/, "comment", "@blockComment"],
          [/^-{4,}\s*MODULE\b/, "keyword"],
          [/^={4,}/, "delimiter"],
          [/"([^"\\]|\\.)*"/, "string"],
          [/\b\d+\b/, "number"],
          [/\\(?:in|notin|subseteq|cup|cap|union|intersect|A|E|X|o)\b/, "operator"],
          [/\/\\|\\\/|<=>|=>|\|->|->|<-|==|\/=|<=|>=|<<|>>|\.\.|'/, "operator"],
          [
            /[A-Za-z_][A-Za-z0-9_]*/,
            {
              cases: {
                "@keywords": "keyword",
                "@default": "identifier",
              },
            },
          ],
          [/[{}()[\],.:;!@]/, "delimiter"],
        ],
        blockComment: [
          [/\*\)/, "comment", "@pop"],
          [/\(\*/, "comment", "@push"],
          [/[^(*]+/, "comment"],
          [/[(*]/, "comment"],
        ],
      },
    });
  }

  // Configure multi-file TypeScript IntelliSense (matching Kora's allowImportingTsExtensions)
  monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
    target: monaco.languages.typescript.ScriptTarget.ESNext,
    module: monaco.languages.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    allowNonTsExtensions: true,
    allowImportingTsExtensions: true,
    strict: true,
    noEmit: true,
    esModuleInterop: true,
  });

  monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: false,
    noSyntaxValidation: false,
  });

  return monaco;
}

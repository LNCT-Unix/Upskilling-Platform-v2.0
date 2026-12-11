
import { useState } from "react";
import Editor from "@monaco-editor/react";
import { Settings, Maximize2, RotateCcw } from "lucide-react";

function CodeEditor() {
  const [language, setLanguage] = useState("java");

  const [code, setCode] = useState("");

  const languages = [
    { label: "Java", value: "java" },
    { label: "Python", value: "python" },
    { label: "C++", value: "cpp" },
    { label: "JavaScript", value: "javascript" },
  ];

  const handleLanguageChange = (event) => {
    setLanguage(event.target.value);
    setCode("");
  };

  const handleEditorChange = (value) => {
    setCode(value || "");
  };

  const handleReset = () => {
    setCode("");
  };

  return (
    <div className="h-full flex flex-col bg-white">

      {/* Editor Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">

        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-violet-600"></span>

          <span className="text-sm font-semibold text-slate-700">
            Code Editor
          </span>
        </div>

        <div className="flex items-center gap-3">

          {/* Language Selector */}
          <select
            value={language}
            onChange={handleLanguageChange}
            className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-violet-500"
          >
            {languages.map((lang) => (
              <option key={lang.value} value={lang.value}>
                {lang.label}
              </option>
            ))}
          </select>

          {/* Reset Button */}
          <button
            onClick={handleReset}
            title="Clear editor"
            className="p-2 text-slate-500 hover:text-violet-600 hover:bg-violet-50 rounded-lg transition"
          >
            <RotateCcw size={17} />
          </button>

          <button
            title="Editor settings"
            className="p-2 text-slate-500 hover:text-violet-600 hover:bg-violet-50 rounded-lg transition"
          >
            <Settings size={17} />
          </button>

        </div>
      </div>

      {/* Monaco Editor */}
      <div className="flex-1 min-h-0">

        <Editor
          height="100%"
          language={language}
          theme="light"
          value={code}
          onChange={handleEditorChange}
          options={{
            fontSize: 14,
            fontFamily: "Consolas, monospace",
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            lineNumbers: "on",
            tabSize: 4,
            wordWrap: "on",
            padding: {
              top: 16,
              bottom: 16,
            },
            suggestOnTriggerCharacters: true,
            quickSuggestions: true,
          }}
        />

      </div>

      {/* Editor Footer */}
      <div className="flex items-center justify-between px-4 py-2 border-t border-slate-200 bg-slate-50">

        <span className="text-xs text-slate-500">
          {language.toUpperCase()}
        </span>

        <span className="text-xs text-slate-400">
          {code.length} characters
        </span>

      </div>

    </div>
  );
}

export default CodeEditor;

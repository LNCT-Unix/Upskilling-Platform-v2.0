
import { useState } from "react";
import { FlaskConical, Terminal, Plus, LockKeyhole } from "lucide-react";

function TestCases() {
  const [activeTab, setActiveTab] = useState("sample");

  const [customInput, setCustomInput] = useState("");

  return (
    <div className="h-full flex flex-col gap-4">

      {/* Test Case Tabs */}
      <div className="flex items-center justify-between">

        <div className="flex items-center gap-2">

          <button
            onClick={() => setActiveTab("sample")}
            className={`px-3 py-2 text-sm rounded-lg transition ${
              activeTab === "sample"
                ? "bg-violet-100 text-violet-700 font-medium"
                : "text-slate-500 hover:bg-slate-100"
            }`}
          >
            Sample Test Cases
          </button>

          <button
            onClick={() => setActiveTab("custom")}
            className={`px-3 py-2 text-sm rounded-lg transition ${
              activeTab === "custom"
                ? "bg-violet-100 text-violet-700 font-medium"
                : "text-slate-500 hover:bg-slate-100"
            }`}
          >
            Custom Input
          </button>

        </div>

        <span className="text-xs text-slate-400">
          {activeTab === "sample" ? "Backend data pending" : "Manual input"}
        </span>

      </div>

      {/* Sample Test Cases */}
      {activeTab === "sample" && (

        <div className="flex-1 flex flex-col items-center justify-center text-center py-6">

          <div className="w-11 h-11 rounded-xl bg-violet-50 flex items-center justify-center mb-3">
            <FlaskConical size={22} className="text-violet-600" />
          </div>

          <h3 className="text-sm font-semibold text-slate-700">
            No Test Cases Available
          </h3>

          <p className="text-xs text-slate-500 mt-2 max-w-xs leading-5">
            Sample test cases will appear here when you select a coding problem.
          </p>

          <div className="flex items-center gap-2 mt-4 text-xs text-slate-400">
            <LockKeyhole size={13} />
            Waiting for backend integration
          </div>

        </div>

      )}

      {/* Custom Input */}
      {activeTab === "custom" && (

        <div className="flex-1 flex flex-col gap-3">

          <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <Terminal size={16} className="text-violet-600" />
            Enter Custom Input
          </div>

          <textarea
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder="Enter your input here..."
            className="flex-1 min-h-[100px] w-full resize-none rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
          />

          <div className="flex justify-between items-center">

            <span className="text-xs text-slate-400">
              {customInput.length} characters
            </span>

            <button
              onClick={() => setCustomInput("")}
              className="text-xs text-violet-600 hover:text-violet-800 font-medium"
            >
              Clear Input
            </button>

          </div>

        </div>

      )}

    </div>
  );
}

export default TestCases;


import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Terminal,
  FileCode2,
} from "lucide-react";

function SubmissionResult({ result = null, loading = false, error = null }) {

  // Loading State
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-10">
        <div className="w-8 h-8 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin" />

        <p className="text-sm text-slate-500 mt-3">
          Evaluating your submission...
        </p>
      </div>
    );
  }

  // Error State
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-10">
        <AlertCircle size={30} className="text-red-500 mb-3" />

        <h3 className="text-sm font-semibold text-slate-700">
          Something went wrong
        </h3>

        <p className="text-sm text-slate-500 mt-2">
          {error}
        </p>
      </div>
    );
  }

  // Empty State
  if (!result) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-10">

        <div className="w-12 h-12 rounded-xl bg-violet-50 flex items-center justify-center mb-3">
          <Terminal size={24} className="text-violet-600" />
        </div>

        <h3 className="text-sm font-semibold text-slate-700">
          No Execution Results
        </h3>

        <p className="text-xs text-slate-500 mt-2 max-w-xs">
          Your code execution and submission results will appear here.
        </p>

      </div>
    );
  }

  const status = result.status;

  const statusConfig = {
    Accepted: {
      icon: CheckCircle2,
      color: "text-green-600",
      background: "bg-green-50",
    },
    "Wrong Answer": {
      icon: XCircle,
      color: "text-red-600",
      background: "bg-red-50",
    },
    "Runtime Error": {
      icon: AlertCircle,
      color: "text-red-600",
      background: "bg-red-50",
    },
    "Compilation Error": {
      icon: FileCode2,
      color: "text-orange-600",
      background: "bg-orange-50",
    },
    "Time Limit Exceeded": {
      icon: Clock,
      color: "text-orange-600",
      background: "bg-orange-50",
    },
  };

  const config = statusConfig[status] || statusConfig["Wrong Answer"];
  const StatusIcon = config.icon;

  return (
    <div className="space-y-4">

      {/* Status */}
      <div className={`flex items-center gap-3 p-4 rounded-xl ${config.background}`}>

        <StatusIcon size={25} className={config.color} />

        <div>
          <h3 className={`font-semibold ${config.color}`}>
            {status}
          </h3>

          <p className="text-xs text-slate-500 mt-1">
            Submission evaluation completed
          </p>
        </div>

      </div>

      {/* Execution Details */}
      <div className="grid grid-cols-2 gap-3">

        <div className="border border-slate-200 rounded-lg p-3">
          <p className="text-xs text-slate-500">Runtime</p>
          <p className="text-sm font-semibold text-slate-700 mt-1">
            {result.runtime ?? "—"}
          </p>
        </div>

        <div className="border border-slate-200 rounded-lg p-3">
          <p className="text-xs text-slate-500">Memory</p>
          <p className="text-sm font-semibold text-slate-700 mt-1">
            {result.memory ?? "—"}
          </p>
        </div>

      </div>

      {/* Test Case Summary */}
      {result.passedTestCases != null &&
        result.totalTestCases != null && (
          <p className="text-sm text-slate-600">
            Passed Test Cases:{" "}
            <span className="font-semibold text-violet-600">
              {result.passedTestCases}/{result.totalTestCases}
            </span>
          </p>
        )}

      {/* Error or Output */}
      {(result.message || result.output) && (
        <div className="border border-slate-200 rounded-lg p-3">
          <p className="text-xs font-medium text-slate-500 mb-2">
            {result.message ? "Details" : "Output"}
          </p>

          <pre className="text-sm text-slate-700 whitespace-pre-wrap break-words">
            {result.message || result.output}
          </pre>
        </div>
      )}

    </div>
  );
}

export default SubmissionResult;

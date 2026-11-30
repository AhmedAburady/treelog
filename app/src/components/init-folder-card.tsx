import { useState } from "react";
import { EyeOff, FolderPlus, GitBranch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hiddenFilesSentence } from "@/lib/format";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface InitFolderCardProps {
  folderName: string;
  folderPath: string;
  isGitRepo: boolean;
  /** Treelog's files the repo's ignore rules hide; initializing adds exceptions for them. */
  hiddenFiles: string[];
  isInitializing: boolean;
  onInitialize: (maxDepth: number, initGit: boolean) => void;
}

const INIT_DEPTH_LABELS: Record<string, string> = {
  "3": "Depth 3 (Recommended)",
  "0": "Unlimited",
  "2": "Depth 2",
  "4": "Depth 4",
};

export function InitFolderCard({
  folderName,
  folderPath,
  isGitRepo,
  hiddenFiles,
  isInitializing,
  onInitialize,
}: InitFolderCardProps) {
  const [depth, setDepth] = useState("3");
  const [initGit, setInitGit] = useState(true);

  return (
    <div className="flex flex-1 flex-col items-center justify-center p-8">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-5">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-lg bg-secondary text-foreground">
            <FolderPlus className="size-4" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-medium text-foreground">{folderName}</h2>
            <p className="truncate text-xs text-muted-foreground" title={folderPath}>
              Not tracked by Treelog yet
            </p>
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Create a hidden <code className="text-foreground/85">.treelog.json</code> index in this
          folder to browse its tree and track changes over time.
        </p>

        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-foreground/90">Scan depth</span>
            <Select
              value={depth}
              onValueChange={(val) => {
                if (val !== null) setDepth(val);
              }}
            >
              <SelectTrigger size="sm" className="h-8 bg-secondary/70 px-2.5 text-xs">
                <SelectValue>{INIT_DEPTH_LABELS[depth] ?? "Depth 3"}</SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="3">Depth 3 (Recommended)</SelectItem>
                <SelectItem value="2">Depth 2</SelectItem>
                <SelectItem value="4">Depth 4</SelectItem>
                <SelectItem value="0">Unlimited</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg bg-secondary/50 p-2.5">
            <input
              type="checkbox"
              checked={initGit}
              onChange={(e) => setInitGit(e.target.checked)}
              className="mt-0.5 size-3.5 accent-foreground"
            />
            <span className="space-y-0.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <GitBranch className="size-3.5 text-muted-foreground" />
                {isGitRepo ? "Commit initial snapshot" : "Initialize git history"}
              </span>
              <span className="block text-xs text-muted-foreground">
                {isGitRepo
                  ? "Stages .treelog.json and records the baseline commit."
                  : "Creates a git repo that tracks only .treelog.json and .treelogignore."}
              </span>
            </span>
          </label>

          {initGit && hiddenFiles.length > 0 && (
            <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              <EyeOff className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {hiddenFilesSentence(hiddenFiles)} by{" "}
                <code className="text-foreground/85">.gitignore</code>. Treelog will add{" "}
                {hiddenFiles.length === 1 ? "a line" : `${hiddenFiles.length} lines`} to keep{" "}
                {hiddenFiles.length === 1 ? "it" : "them"} tracked.
              </span>
            </p>
          )}
        </div>

        <Button
          size="sm"
          disabled={isInitializing}
          onClick={() => onInitialize(Number(depth) || 0, initGit)}
          className="mt-4 h-8 w-full text-xs"
        >
          {isInitializing ? "Initializing…" : "Initialize Treelog"}
        </Button>
      </div>
    </div>
  );
}

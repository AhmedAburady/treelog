import { ChevronsDownUp, ChevronsUpDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DiffCounts } from "@/types";

export type DiffMode = "commit" | "since";

const DEPTH_LABELS: Record<string, string> = {
  "0": "All",
  "1": "Depth 1",
  "2": "Depth 2",
  "3": "Depth 3",
  "4": "Depth 4",
};

interface TopToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  showCommitMode: boolean;
  showDiffControls: boolean;
  diffCounts: DiffCounts | null;
  diffMode: DiffMode;
  onDiffModeChange: (mode: DiffMode) => void;
  changesOnly: boolean;
  onChangesOnlyChange: (changesOnly: boolean) => void;
  maxDepth: string;
  onMaxDepthChange: (depth: string) => void;
  hasTree: boolean;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}

export function TopToolbar({
  search,
  onSearchChange,
  showCommitMode,
  showDiffControls,
  diffCounts,
  diffMode,
  onDiffModeChange,
  changesOnly,
  onChangesOnlyChange,
  maxDepth,
  onMaxDepthChange,
  hasTree,
  onExpandAll,
  onCollapseAll,
}: TopToolbarProps) {
  return (
    <div
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3"
    >
      <div className="relative flex w-64 max-w-full items-center">
        <Search className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter files and folders…"
          aria-label="Filter files and folders"
          className="h-8 border-transparent bg-secondary/70 pl-8 pr-7 text-[0.8125rem] placeholder:text-muted-foreground/70 hover:bg-secondary focus:border-border focus:bg-secondary"
        />
        {search && (
          <button
            type="button"
            aria-label="Clear filter"
            onClick={() => onSearchChange("")}
            className="absolute right-2 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        {showDiffControls && diffCounts && (
          <>
            <div className="flex items-center gap-2 rounded-md bg-secondary/70 px-2.5 py-1 font-mono text-xs tabular-nums">
              <span className="text-change-added">+{diffCounts.added}</span>
              <span className="text-change-modified">~{diffCounts.modified}</span>
              {diffCounts.moved > 0 && (
                <span className="text-change-moved">⇄{diffCounts.moved}</span>
              )}
              <span className="text-change-deleted">-{diffCounts.deleted}</span>
            </div>

            {showCommitMode && (
              <ToggleGroup
                value={[diffMode]}
                onValueChange={(vals) => {
                  const picked = vals[vals.length - 1];
                  if (picked === "commit" || picked === "since") {
                    onDiffModeChange(picked);
                  }
                }}
                size="sm"
                spacing={0}
                className="rounded-md bg-secondary/70 p-0.5"
              >
                <ToggleGroupItem
                  value="commit"
                  className="h-7 rounded-sm px-2.5 text-xs data-pressed:bg-accent data-pressed:text-foreground"
                >
                  This commit
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="since"
                  className="h-7 rounded-sm px-2.5 text-xs data-pressed:bg-accent data-pressed:text-foreground"
                >
                  Since → now
                </ToggleGroupItem>
              </ToggleGroup>
            )}

            <ToggleGroup
              value={[changesOnly ? "changes" : "all"]}
              onValueChange={(vals) => {
                const picked = vals[vals.length - 1];
                if (picked === "changes") onChangesOnlyChange(true);
                if (picked === "all") onChangesOnlyChange(false);
              }}
              size="sm"
              spacing={0}
              className="rounded-md bg-secondary/70 p-0.5"
            >
              <ToggleGroupItem
                value="all"
                className="h-7 rounded-sm px-2.5 text-xs data-pressed:bg-accent data-pressed:text-foreground"
              >
                All
              </ToggleGroupItem>
              <ToggleGroupItem
                value="changes"
                className="h-7 rounded-sm px-2.5 text-xs data-pressed:bg-accent data-pressed:text-foreground"
              >
                Changes
              </ToggleGroupItem>
            </ToggleGroup>
          </>
        )}

        <Select
          value={maxDepth}
          onValueChange={(val) => {
            if (val !== null) onMaxDepthChange(val);
          }}
        >
          <SelectTrigger
            size="sm"
            className="h-8 border-transparent bg-secondary/70 px-2.5 text-xs hover:bg-secondary"
          >
            <SelectValue>{DEPTH_LABELS[maxDepth] ?? "All"}</SelectValue>
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="0">All</SelectItem>
            <SelectItem value="1">Depth 1</SelectItem>
            <SelectItem value="2">Depth 2</SelectItem>
            <SelectItem value="3">Depth 3</SelectItem>
            <SelectItem value="4">Depth 4</SelectItem>
          </SelectContent>
        </Select>

        <div className="flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Expand all folders"
                  onClick={onExpandAll}
                  disabled={!hasTree}
                  className="size-7 text-muted-foreground hover:text-foreground"
                />
              }
            >
              <ChevronsUpDown className="size-4" />
            </TooltipTrigger>
            <TooltipContent side="bottom">Expand all</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Collapse all folders"
                  onClick={onCollapseAll}
                  disabled={!hasTree}
                  className="size-7 text-muted-foreground hover:text-foreground"
                />
              }
            >
              <ChevronsDownUp className="size-4" />
            </TooltipTrigger>
            <TooltipContent side="bottom">Collapse all</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}

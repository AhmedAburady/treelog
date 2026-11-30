import type { RefObject } from "react";
import { ChevronsDownUp, ChevronsUpDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { MOD_KEY } from "@/lib/format";
import { cn } from "@/lib/utils";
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
  title: string | null;
  search: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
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
  title,
  search,
  searchInputRef,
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
  const { state, isMobile } = useSidebar();

  return (
    <div className="shrink-0 border-b border-border">
      {/* Row 1: Minimal draggable bar (matches bomby AppHeader) */}
      <div
        data-tauri-drag-region
        className={cn(
          "flex h-[calc(56px-1rem)] items-center gap-2 px-3",
          (state === "collapsed" || isMobile) && "pl-20",
        )}
      >
        <SidebarTrigger className="-ml-1 text-muted-foreground hover:text-foreground" />
        <Separator
          orientation="vertical"
          className="mr-1 data-vertical:h-4 data-vertical:self-center"
        />
        <span className="pointer-events-none min-w-0 flex-1 truncate text-sm font-medium text-foreground/90">
          {title ?? "Treelog"}
        </span>

        {hasTree && (
          <div className="flex shrink-0 items-center gap-1.5">
            <Select
              value={maxDepth}
              onValueChange={(val) => {
                if (val !== null) onMaxDepthChange(val);
              }}
            >
              <SelectTrigger
                size="sm"
                className="h-7 border-transparent bg-secondary/70 px-2 text-xs hover:bg-secondary"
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

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Expand all folders"
                    onClick={onExpandAll}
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
                    className="size-7 text-muted-foreground hover:text-foreground"
                  />
                }
              >
                <ChevronsDownUp className="size-4" />
              </TooltipTrigger>
              <TooltipContent side="bottom">Collapse all</TooltipContent>
            </Tooltip>
          </div>
        )}
      </div>

      {/* Row 2: Wrapping filter + diff bar (never crops at any window width) */}
      {hasTree && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-1.5">
          <div className="relative flex min-w-44 flex-1 max-w-sm items-center">
            <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter files and folders…"
              aria-label="Filter files and folders"
              className="h-7 border-transparent bg-secondary/70 pl-8 pr-14 text-xs placeholder:text-muted-foreground/70 hover:bg-secondary focus:border-border focus:bg-secondary"
            />
            {search ? (
              <button
                type="button"
                aria-label="Clear filter"
                onClick={() => onSearchChange("")}
                className="absolute right-2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : (
              <KbdGroup className="pointer-events-none absolute right-1.5">
                <Kbd className="h-4 min-w-4 text-[0.625rem]">{MOD_KEY}</Kbd>
                <Kbd className="h-4 min-w-4 text-[0.625rem]">/</Kbd>
              </KbdGroup>
            )}
          </div>

          {showDiffControls && diffCounts && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-2 rounded-md bg-secondary/70 px-2 py-1 font-mono text-xs tabular-nums">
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
                    className="h-6 rounded-sm px-2 text-xs data-pressed:bg-accent data-pressed:text-foreground"
                  >
                    This commit
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="since"
                    className="h-6 rounded-sm px-2 text-xs data-pressed:bg-accent data-pressed:text-foreground"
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
                  className="h-6 rounded-sm px-2 text-xs data-pressed:bg-accent data-pressed:text-foreground"
                >
                  All
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="changes"
                  className="h-6 rounded-sm px-2 text-xs data-pressed:bg-accent data-pressed:text-foreground"
                >
                  Changes
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

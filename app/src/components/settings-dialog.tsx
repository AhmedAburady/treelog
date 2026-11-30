import { Monitor, Moon, Sun } from "lucide-react";
import { type Theme, useTheme } from "@/components/theme-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const { theme, setTheme } = useTheme();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">Settings</DialogTitle>
          <DialogDescription className="text-xs">
            Appearance and window preferences.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-4 py-2">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-foreground">Theme</div>
            <div className="text-[11px] text-muted-foreground">
              Follows macOS appearance by default
            </div>
          </div>

          <ToggleGroup
            value={[theme]}
            onValueChange={(vals) => {
              const picked = vals[vals.length - 1];
              if (picked === "system" || picked === "light" || picked === "dark") {
                setTheme(picked as Theme);
              }
            }}
            size="sm"
            spacing={0}
            className="rounded-md bg-secondary p-0.5"
          >
            <ToggleGroupItem
              value="system"
              className="h-7 gap-1.5 rounded-sm px-2 text-xs data-pressed:bg-background data-pressed:text-foreground"
            >
              <Monitor className="size-3.5" />
              System
            </ToggleGroupItem>
            <ToggleGroupItem
              value="light"
              className="h-7 gap-1.5 rounded-sm px-2 text-xs data-pressed:bg-background data-pressed:text-foreground"
            >
              <Sun className="size-3.5" />
              Light
            </ToggleGroupItem>
            <ToggleGroupItem
              value="dark"
              className="h-7 gap-1.5 rounded-sm px-2 text-xs data-pressed:bg-background data-pressed:text-foreground"
            >
              <Moon className="size-3.5" />
              Dark
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </DialogContent>
    </Dialog>
  );
}

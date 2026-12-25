import type * as React from "react";
import { BriefingSidebarButton } from "@/components/afk-briefing-dialog";
import { SettingsSidebarButton } from "@/components/api-key-dialog";
import { DoodleLogo } from "@/components/doodle-logo";
import {
  McpSidebarButton,
  MemorySidebarButton,
} from "@/components/doodle-modals";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { ThreadList } from "@/components/thread-list.aui";

export function ThreadListSidebar({
  ...props
}: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar {...props}>
      <SidebarHeader className="aui-sidebar-header mb-2 border-b">
        <div className="aui-sidebar-header-content flex items-center justify-between">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" tooltip="Doodle">
                <div className="aui-sidebar-header-icon-wrapper flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-white text-neutral-900">
                  <DoodleLogo className="aui-sidebar-header-icon size-5" />
                </div>
                <div className="aui-sidebar-header-heading me-6 flex flex-col gap-0.5 leading-none group-data-[collapsible=icon]:hidden">
                  <span className="aui-sidebar-header-title font-semibold">
                    Doodle{" "}
                    <span className="text-muted-foreground text-[10px] font-normal">
                      v1
                    </span>
                  </span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </div>
      </SidebarHeader>
      <SidebarContent className="aui-sidebar-content px-2 group-data-[collapsible=icon]:px-1.5">
        <ThreadList />
      </SidebarContent>
      {props.collapsible !== "none" && <SidebarRail />}
      <SidebarFooter className="aui-sidebar-footer border-t">
        <SidebarMenu>
          <BriefingSidebarButton />
          <MemorySidebarButton />
          <McpSidebarButton />
          <SidebarMenuItem>
            <SettingsSidebarButton />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

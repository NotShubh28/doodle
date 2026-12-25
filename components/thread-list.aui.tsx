"use client";

import GlideSelect, { type GlideSelectOptionObject } from "@/components/GlideSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  resolveThreadMeta,
  setThreadMode,
  toggleThreadPinned,
  toggleThreadStarred,
  useAllThreadMetadata,
  useThreadMetadata,
  type ThreadFilter,
  type ThreadMode,
} from "@/lib/thread-metadata";
import { cn } from "@/lib/utils";
import {
  AuiIf,
  ThreadListItemMorePrimitive,
  ThreadListItemPrimitive,
  ThreadListPrimitive,
  useAui,
  useAuiState,
} from "@assistant-ui/react";
import {
  ArchiveIcon,
  CheckIcon,
  Code2Icon,
  GraduationCapIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
  TrashIcon,
  UserIcon,
} from "lucide-react";
import {
  forwardRef,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentPropsWithoutRef,
  type FC,
} from "react";

const THREAD_MODE_CONFIG: Record<
  ThreadMode,
  { label: string; colorClass: string }
> = {
  personal: { label: "Personal", colorClass: "text-[#46bfa6]" },
  coding: { label: "Coding", colorClass: "text-[#fc995c]" },
  study: { label: "Study", colorClass: "text-[#a689ff]" },
};

const ThreadModeIcon: FC<{ mode: ThreadMode; className?: string }> = ({
  mode,
  className,
}) => {
  const colorClass = THREAD_MODE_CONFIG[mode].colorClass;
  if (mode === "coding") {
    return (
      <Code2Icon
        aria-hidden="true"
        className={cn("size-3.5 shrink-0", colorClass, className)}
      />
    );
  }
  if (mode === "study") {
    return (
      <GraduationCapIcon
        aria-hidden="true"
        className={cn("size-3.5 shrink-0", colorClass, className)}
      />
    );
  }
  return (
    <UserIcon
      aria-hidden="true"
      className={cn("size-3.5 shrink-0", colorClass, className)}
    />
  );
};

const THREAD_FILTER_OPTIONS: Array<{
  id: ThreadFilter;
  label: string;
}> = [
  { id: "all", label: "All Threads" },
  { id: "coding", label: "Coding" },
  { id: "personal", label: "Personal" },
  { id: "study", label: "Study" },
  { id: "starred", label: "Starred" },
  { id: "pinned", label: "Pinned" },
];

export const ThreadListFilterBar: FC<{
  value: ThreadFilter;
  onValueChange: (value: ThreadFilter) => void;
}> = ({ value, onValueChange }) => {
  const threadIds = useAuiState((s) => s.threads.threadIds);
  const threadItems = useAuiState((s) => s.threads.threadItems);
  const metadataMap = useAllThreadMetadata();

  const counts = useMemo(() => {
    const itemsById = new Map(threadItems.map((item) => [item.id, item]));
    const result: Record<ThreadFilter, number> = {
      all: threadIds.length,
      coding: 0,
      personal: 0,
      study: 0,
      starred: 0,
      pinned: 0,
    };
    for (const id of threadIds) {
      const meta = resolveThreadMeta(
        metadataMap,
        id,
        itemsById.get(id)?.remoteId,
      );
      result[meta.mode] += 1;
      if (meta.starred) result.starred += 1;
      if (meta.pinned) result.pinned += 1;
    }
    return result;
  }, [threadIds, threadItems, metadataMap]);

  const options: GlideSelectOptionObject[] = useMemo(
    () =>
      THREAD_FILTER_OPTIONS.map((option) => ({
        value: option.id,
        textValue: option.label,
        tag: String(counts[option.id]),
        label: (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {option.id === "coding" && (
              <ThreadModeIcon mode="coding" className="size-3.5" />
            )}
            {option.id === "personal" && (
              <ThreadModeIcon mode="personal" className="size-3.5" />
            )}
            {option.id === "study" && (
              <ThreadModeIcon mode="study" className="size-3.5" />
            )}
            {option.id === "starred" && (
              <StarIcon
                aria-hidden="true"
                className="size-3.5 shrink-0 fill-amber-400 text-amber-400"
              />
            )}
            {option.id === "pinned" && (
              <PinIcon
                aria-hidden="true"
                className="text-muted-foreground size-3.5 shrink-0"
              />
            )}
            <span className="truncate">{option.label}</span>
          </span>
        ),
      })),
    [counts],
  );

  return (
    <div
      data-slot="aui_thread-list-filter-bar"
      className="px-0.5 py-1 group-data-[collapsible=icon]:hidden"
    >
      <GlideSelect
        options={options}
        value={value}
        onChange={(next) => onValueChange(next as ThreadFilter)}
        ariaLabel="Filter threads"
        showTags
        accentColor="var(--foreground)"
        surfaceColor="var(--popover)"
        highlightColor="var(--accent)"
        textColor="var(--popover-foreground)"
        size="sm"
        radius={10}
        menuWidth="100%"
        placement="bottom"
        align="left"
        popDuration={180}
        glideDuration={220}
        rememberPosition
        className="!block w-full"
      />
    </div>
  );
};

export const ThreadList: FC = () => {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ThreadFilter>("all");
  const hasThreads = useAuiState((s) => s.threads.threadIds.length > 0);

  return (
    <ThreadListRoot>
      <ThreadListNew />
      {hasThreads && (
        <>
          <ThreadListSearch value={search} onValueChange={setSearch} />
          <ThreadListFilterBar value={filter} onValueChange={setFilter} />
        </>
      )}
      <ThreadListItems
        searchQuery={hasThreads ? search : ""}
        filter={hasThreads ? filter : "all"}
      />
    </ThreadListRoot>
  );
};

export const ThreadListSearch = forwardRef<
  HTMLInputElement,
  Omit<ComponentPropsWithoutRef<typeof Input>, "value" | "onChange"> & {
    value: string;
    onValueChange: (value: string) => void;
  }
>(({ className, value, onValueChange, ...props }, ref) => {
  return (
    <div data-slot="aui_thread-list-search" className="relative px-0.5 py-1 group-data-[collapsible=icon]:hidden">
      <SearchIcon
        data-slot="aui_thread-list-search-icon"
        className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
      />
      <Input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        aria-label="Search threads"
        placeholder="Search threads"
        className={cn("h-8 ps-8 text-sm", className)}
        {...props}
      />
    </div>
  );
});

ThreadListSearch.displayName = "ThreadListSearch";

export const ThreadListRoot: FC<
  ComponentPropsWithoutRef<typeof ThreadListPrimitive.Root>
> = ({ className, ...props }) => {
  return (
    <ThreadListPrimitive.Root
      data-slot="aui_thread-list-root"
      className={cn("flex flex-col gap-0.5", className)}
      {...props}
    />
  );
};

export const ThreadListItems: FC<
  ComponentPropsWithoutRef<"div"> & {
    searchQuery?: string;
    filter?: ThreadFilter;
  }
> = ({ className, searchQuery = "", filter = "all", ...props }) => {
  return (
    <div
      data-slot="aui_thread-list-items"
      className={cn("flex flex-col gap-0.5 empty:hidden group-data-[collapsible=icon]:hidden", className)}
      {...props}
    >
      <AuiIf condition={(s) => s.threads.isLoading}>
        <ThreadListLoading />
      </AuiIf>
      <AuiIf condition={(s) => !s.threads.isLoading}>
        <ThreadListItemGroups searchQuery={searchQuery} filter={filter} />
      </AuiIf>
    </div>
  );
};

const dateGroupLabel = (
  date: Date | undefined,
  startOfToday: number,
  startOfYesterday: number,
): string => {
  if (!date || date.getTime() >= startOfToday) return "Today";
  if (date.getTime() >= startOfYesterday) return "Yesterday";
  return "Earlier";
};

const startOfLocalDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const subscribeToNextDay = (onDayChange: () => void) => {
  let timeout: number;
  const scheduleNextDay = () => {
    const now = new Date();
    const startOfTomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    ).getTime();
    timeout = window.setTimeout(() => {
      onDayChange();
      scheduleNextDay();
    }, startOfTomorrow - now.getTime());
  };
  scheduleNextDay();
  return () => window.clearTimeout(timeout);
};

const getStartOfToday = () => startOfLocalDay(new Date());

// A server render and hydration see no day start, so a prerender never reads
// the clock; a client-only mount groups on its first render.
const getServerStartOfToday = () => undefined;

const useStartOfToday = () =>
  useSyncExternalStore<number | undefined>(
    subscribeToNextDay,
    getStartOfToday,
    getServerStartOfToday,
  );

export type ThreadListGroup = { label: string; indices: number[] };

/**
 * Filters the thread list by title and buckets the matches by last activity
 * (Today, Yesterday, Earlier). `groups` is null when no thread carries a date
 * or while the local day start is unknown during server render and hydration,
 * in which case `filteredIndices` keeps the runtime order.
 */
export const useThreadListGroups = (
  searchQuery = "",
  filter: ThreadFilter = "all",
) => {
  const threadIds = useAuiState((s) => s.threads.threadIds);
  const threadItems = useAuiState((s) => s.threads.threadItems);
  const metadataMap = useAllThreadMetadata();

  const query = searchQuery.trim().toLowerCase();
  const startOfToday = useStartOfToday();

  return useMemo(() => {
    const itemsById = new Map(threadItems.map((item) => [item.id, item]));
    const dates = threadIds.map((id) => itemsById.get(id)?.lastMessageAt);
    const metaByIndex = threadIds.map((id) => {
      const item = itemsById.get(id);
      return resolveThreadMeta(metadataMap, id, item?.remoteId);
    });

    const filteredIndices = threadIds
      .map((id, index) => ({ id, index }))
      .filter(({ id, index }) => {
        if (query) {
          const title = (itemsById.get(id)?.title || "New Chat").toLowerCase();
          if (!title.includes(query)) return false;
        }
        const meta = metaByIndex[index];
        if (filter === "starred") return meta.starred;
        if (filter === "pinned") return meta.pinned;
        if (filter === "coding" || filter === "personal" || filter === "study") {
          return meta.mode === filter;
        }
        return true;
      })
      .map(({ index }) => index);

    const hasDates = filteredIndices.some((index) => dates[index]);
    const time = (index: number) =>
      dates[index]?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const sortIndices = (indices: number[]) =>
      hasDates ? [...indices].sort((a, b) => time(b) - time(a)) : indices;

    if (filter === "pinned" || filter === "starred") {
      if (filteredIndices.length === 0) {
        return { threadIds, filteredIndices, groups: null };
      }
      return {
        threadIds,
        filteredIndices,
        groups: [
          {
            label: filter === "pinned" ? "Pinned" : "Starred",
            indices: sortIndices(filteredIndices),
          },
        ],
      };
    }

    const pinnedIndices = sortIndices(
      filteredIndices.filter((index) => metaByIndex[index].pinned),
    );
    const starredIndices = sortIndices(
      filteredIndices.filter(
        (index) => metaByIndex[index].starred && !metaByIndex[index].pinned,
      ),
    );
    const regularIndices = filteredIndices.filter(
      (index) => !metaByIndex[index].pinned && !metaByIndex[index].starred,
    );

    const result: ThreadListGroup[] = [];
    if (pinnedIndices.length > 0) {
      result.push({ label: "Pinned", indices: pinnedIndices });
    }
    if (starredIndices.length > 0) {
      result.push({ label: "Starred", indices: starredIndices });
    }

    if (startOfToday === undefined || !regularIndices.some((index) => dates[index])) {
      if (result.length === 0) {
        return { threadIds, filteredIndices, groups: null };
      }
      if (regularIndices.length > 0) {
        result.push({ label: "Recent", indices: regularIndices });
      }
      return { threadIds, filteredIndices, groups: result };
    }

    const yesterday = new Date(startOfToday);
    yesterday.setDate(yesterday.getDate() - 1);
    const startOfYesterday = yesterday.getTime();
    const sortedRegular = [...regularIndices].sort((a, b) => time(b) - time(a));

    for (const index of sortedRegular) {
      const label = dateGroupLabel(
        dates[index],
        startOfToday,
        startOfYesterday,
      );
      const lastGroup = result[result.length - 1];
      if (lastGroup?.label === label) {
        lastGroup.indices.push(index);
      } else {
        result.push({ label, indices: [index] });
      }
    }
    return { threadIds, filteredIndices, groups: result };
  }, [threadIds, threadItems, metadataMap, query, filter, startOfToday]);
};

const ThreadListItemGroups: FC<{
  searchQuery?: string;
  filter?: ThreadFilter;
}> = ({ searchQuery = "", filter = "all" }) => {
  const { threadIds, filteredIndices, groups } = useThreadListGroups(
    searchQuery,
    filter,
  );
  const query = searchQuery.trim();

  if ((query || filter !== "all") && filteredIndices.length === 0) {
    return (
      <div
        data-slot="aui_thread-list-empty"
        className="text-muted-foreground px-2.5 py-4 text-sm"
      >
        {filter !== "all" && !query
          ? `No ${filter} threads found`
          : "No threads found"}
      </div>
    );
  }

  if (!groups) {
    return filteredIndices.map((index) => (
      <ThreadListPrimitive.ItemByIndex
        key={threadIds[index]}
        index={index}
        components={{ ThreadListItem }}
      />
    ));
  }

  return groups.map((group) => (
    <Fragment key={group.label}>
      <div
        data-slot="aui_thread-list-group-label"
        className="text-muted-foreground flex items-center gap-1.5 px-2.5 pt-3 pb-1 text-xs font-medium"
      >
        {group.label === "Pinned" && (
          <PinIcon aria-hidden="true" className="size-3 shrink-0" />
        )}
        {group.label === "Starred" && (
          <StarIcon
            aria-hidden="true"
            className="size-3 shrink-0 fill-amber-400 text-amber-400"
          />
        )}
        <span>{group.label}</span>
      </div>
      {group.indices.map((index) => (
        <ThreadListPrimitive.ItemByIndex
          key={threadIds[index]}
          index={index}
          components={{ ThreadListItem }}
        />
      ))}
    </Fragment>
  ));
};

export const ThreadListNew = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<typeof Button> & { labelClassName?: string }
>(({ className, labelClassName, children, ...props }, ref) => {
  return (
    <ThreadListPrimitive.New render={<Button ref={ref} variant="ghost" data-slot="aui_thread-list-new" className={cn(
                "hover:bg-muted data-active:bg-muted h-8 justify-start gap-2 rounded-md px-2.5 text-sm font-normal group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0",
                className,
              )} {...props} />}>{children ?? (
                <>
                  <PlusIcon
                    data-slot="aui_thread-list-new-icon"
                    className="size-4 shrink-0"
                  />
                  <span
                    data-slot="aui_thread-list-new-label"
                    className={cn("whitespace-nowrap group-data-[collapsible=icon]:hidden", labelClassName)}
                  >
                    New Thread
                  </span>
                </>
              )}</ThreadListPrimitive.New>
  );
});

ThreadListNew.displayName = "ThreadListNew";

const ThreadListLoading: FC = () => {
  return (
    <div
      role="status"
      aria-label="Loading threads"
      className="flex items-center justify-center py-3"
    >
      <Loader2Icon
        aria-hidden="true"
        data-slot="aui_thread-list-loading"
        className="text-muted-foreground size-4 animate-spin motion-reduce:animate-none"
      />
    </div>
  );
};

export const ThreadListItem: FC = () => {
  const isRunning = useAuiState((s) => s.threadListItem.isRunning);
  const threadId = useAuiState((s) => s.threadListItem.id);
  const remoteId = useAuiState((s) => s.threadListItem.remoteId);
  const { mode, starred, pinned } = useThreadMetadata(threadId, remoteId);
  const targetId = remoteId || threadId;
  const [isRenaming, setIsRenaming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    if (isRenaming || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    triggerRef.current?.focus();
  }, [isRenaming]);

  return (
    <ThreadListItemPrimitive.Root
      data-slot="aui_thread-list-item"
      className="group hover:bg-muted focus-visible:bg-muted data-active:bg-muted has-focus-visible:bg-muted has-data-[state=open]:bg-muted relative flex h-8 items-center rounded-md transition-colors focus-visible:outline-none"
    >
      {isRenaming ? (
        <ThreadListItemRename
          onDone={(restoreFocus) => {
            restoreFocusRef.current = restoreFocus;
            setIsRenaming(false);
          }}
        />
      ) : (
        <ThreadListItemPrimitive.Trigger
          ref={triggerRef}
          data-slot="aui_thread-list-item-trigger"
          className="focus-visible:ring-ring/50 flex h-full min-w-0 flex-1 items-center rounded-md px-2.5 text-start text-sm outline-none group-hover:pe-9 group-has-focus-visible:pe-9 group-has-data-[state=open]:pe-9 group-data-active:pe-9 focus-visible:ring-1"
        >
          {isRunning ? (
            <Loader2Icon
              aria-hidden
              data-slot="aui_thread-list-item-running"
              className="text-muted-foreground me-1.5 size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
            />
          ) : (
            <ThreadModeIcon mode={mode} className="me-1.5" />
          )}
          <span className="sr-only">{THREAD_MODE_CONFIG[mode].label}: </span>
          <span
            data-slot="aui_thread-list-item-title"
            className="min-w-0 flex-1 truncate"
          >
            <ThreadListItemPrimitive.Title fallback="New Chat" />
          </span>
          {(pinned || starred) && (
            <span className="ms-1.5 flex shrink-0 items-center gap-1 group-hover:hidden group-has-focus-visible:hidden group-has-data-[state=open]:hidden group-data-active:hidden">
              {pinned && (
                <PinIcon
                  aria-label="Pinned"
                  className="text-muted-foreground size-3"
                />
              )}
              {starred && (
                <StarIcon
                  aria-label="Starred"
                  className="size-3 fill-amber-400 text-amber-400"
                />
              )}
            </span>
          )}
          {isRunning && <span className="sr-only">Running</span>}
        </ThreadListItemPrimitive.Trigger>
      )}
      <ThreadListItemMore
        threadId={targetId}
        mode={mode}
        starred={starred}
        pinned={pinned}
        onRename={() => setIsRenaming(true)}
      />
    </ThreadListItemPrimitive.Root>
  );
};

const ThreadListItemRename: FC<{
  onDone: (restoreFocus: boolean) => void;
}> = ({ onDone }) => {
  const aui = useAui();
  const title = useAuiState((s) => s.threadListItem.title) ?? "";
  const [value, setValue] = useState(title);
  const settledRef = useRef(false);
  const selectedRef = useRef(false);

  // Handlers read the input from their event because React 18 drops a `ref` passed to the function component `Input`.
  const commit = (input: HTMLInputElement | null) => {
    if (settledRef.current) return;
    settledRef.current = true;

    const next = value.trim();
    if (!next || next === title) {
      onDone(input !== null);
      return;
    }

    // Deferred so a synchronous throw lands on the rejection path too.
    Promise.resolve()
      .then(() => aui.threadListItem.rename(next))
      .then(
        () => {
          onDone(input?.matches(":focus") === true);
        },
        () => {
          settledRef.current = false;
        },
      );
  };

  const cancel = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    onDone(true);
  };

  return (
    <Input
      autoFocus
      data-slot="aui_thread-list-item-rename"
      aria-label="Rename thread"
      value={value}
      className="h-7 min-w-0 flex-1 ps-2.5 pe-9 text-sm"
      onChange={(event) => setValue(event.target.value)}
      onFocus={(event) => {
        if (selectedRef.current) return;
        selectedRef.current = true;
        event.currentTarget.select();
      }}
      onBlur={() => commit(null)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)
          return;
        if (event.key === "Enter") {
          event.preventDefault();
          commit(event.currentTarget);
        } else if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}
    />
  );
};

const ThreadListItemMore: FC<{
  threadId: string;
  mode: ThreadMode;
  starred: boolean;
  pinned: boolean;
  onRename: () => void;
}> = ({ threadId, mode, starred, pinned, onRename }) => {
  return (
    <ThreadListItemMorePrimitive.Root sharedFocusGroup>
      <ThreadListItemMorePrimitive.Trigger render={<Button variant="ghost" size="icon" data-slot="aui_thread-list-item-more" className="data-[state=open]:bg-accent absolute end-1.5 top-1/2 size-6 -translate-y-1/2 p-0 opacity-0 group-hover:opacity-100 group-has-focus-visible:opacity-100 group-data-active:opacity-100 data-[state=open]:opacity-100" />}><MoreHorizontalIcon className="size-3.5" /><span className="sr-only">More options</span></ThreadListItemMorePrimitive.Trigger>
      <ThreadListItemMorePrimitive.Content
        side="right"
        align="start"
        sideOffset={6}
        data-slot="aui_thread-list-item-more-content"
        className="bg-popover text-popover-foreground data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:animate-out data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 min-w-40 overflow-hidden rounded-xl border p-1.5 motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none"
      >
        <ThreadListItemMorePrimitive.Item
          data-slot="aui_thread-list-item-more-item"
          className="hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none"
          onSelect={() => toggleThreadPinned(threadId)}
        >
          {pinned ? (
            <>
              <PinOffIcon className="size-4" />
              Unpin
            </>
          ) : (
            <>
              <PinIcon className="size-4" />
              Pin
            </>
          )}
        </ThreadListItemMorePrimitive.Item>
        <ThreadListItemMorePrimitive.Item
          data-slot="aui_thread-list-item-more-item"
          className="hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none"
          onSelect={() => toggleThreadStarred(threadId)}
        >
          <StarIcon
            className={cn(
              "size-4",
              starred && "fill-amber-400 text-amber-400",
            )}
          />
          {starred ? "Unstar" : "Star"}
        </ThreadListItemMorePrimitive.Item>
        <div className="bg-border my-1 h-px" role="separator" />
        <div className="text-muted-foreground px-2.5 py-1 text-[11px] font-medium">
          Category
        </div>
        {(["personal", "coding", "study"] as const).map((option) => (
          <ThreadListItemMorePrimitive.Item
            key={option}
            data-slot="aui_thread-list-item-more-item"
            className="hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none"
            onSelect={() => setThreadMode(threadId, option)}
          >
            <ThreadModeIcon mode={option} className="size-4" />
            <span className="flex-1">{THREAD_MODE_CONFIG[option].label}</span>
            {mode === option && <CheckIcon className="size-3.5" />}
          </ThreadListItemMorePrimitive.Item>
        ))}
        <div className="bg-border my-1 h-px" role="separator" />
        <ThreadListItemMorePrimitive.Item
          data-slot="aui_thread-list-item-more-item"
          className="hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none"
          onSelect={onRename}
        >
          <PencilIcon className="size-4" />
          Rename
        </ThreadListItemMorePrimitive.Item>
        <ThreadListItemPrimitive.Archive render={<ThreadListItemMorePrimitive.Item data-slot="aui_thread-list-item-more-item" className="hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none" />}><ArchiveIcon className="size-4" />Archive
                        </ThreadListItemPrimitive.Archive>
        <ThreadListItemPrimitive.Delete render={<ThreadListItemMorePrimitive.Item data-slot="aui_thread-list-item-more-item" className="text-destructive hover:bg-destructive/10 hover:text-destructive focus:bg-destructive/10 focus:text-destructive flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none select-none" />}><TrashIcon className="size-4" />Delete
                        </ThreadListItemPrimitive.Delete>
      </ThreadListItemMorePrimitive.Content>
    </ThreadListItemMorePrimitive.Root>
  );
};

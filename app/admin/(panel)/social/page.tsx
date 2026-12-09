import { CalendarDays, ClipboardList, LineChart } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { AdminPageTitle, FilterLinks, Stat } from "@/components/admin/admin-ui";
import { blankPost, blankStat, type PostFormState, type StatFormState, type TaskFormState } from "@/components/admin/social/form-state";
import { AddPostButton, PostDetails, PostMenu } from "@/components/admin/social/post-controls";
import { AddStatButton, AddTaskButton, ImportTrackerButton, StatMenu, TaskMenu } from "@/components/admin/social/stat-task-controls";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/admin/guard";
import type { SocialPostDoc, SocialStatDoc, SocialTaskDoc } from "@/lib/db/collections";
import { indiaToday } from "@/lib/finance/periods";
import { withQuery } from "@/lib/orders/params";
import {
  CONTENT_TYPE_LABELS,
  engagementRate,
  OVERALL_STATUS_LABELS,
  overallStatus,
  OWNER_ASSIGNEE,
  PLATFORM_STATUS_LABELS,
  socialDashboard,
  SOCIAL_PLATFORM_LABELS,
  SOCIAL_PLATFORMS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  taskDaysLate,
  weekdayOf,
  type OverallStatus,
  type PlatformStatus,
} from "@/lib/social/rules";
import { listSocialPosts, listSocialStats, listSocialTasks, socialPeople, type SocialPerson } from "@/lib/social/store";
import { cn } from "@/lib/utils";

const PATH = "/admin/social";
const TABS = [
  { value: "calendar", label: "Calendar" },
  { value: "performance", label: "Performance" },
  { value: "tasks", label: "Tasks" },
  { value: "dashboard", label: "Dashboard" },
] as const;
type Tab = (typeof TABS)[number]["value"];
// "everything", not "all": FilterLinks uses "all" for the default (no value) chip.
const VIEWS = ["upcoming", "week", "late", "mine", "everything"] as const;
type View = (typeof VIEWS)[number];

// Social media tracker (D-156): the team's content calendar, post numbers, tasks and a dashboard,
// moved from the Excel tracker. Admins with the Social section (D-155).
export default function AdminSocialPage({ searchParams }: PageProps<"/admin/social">) {
  return (
    <>
      <AdminPageTitle title="Social" description="The content calendar, post numbers and team tasks for Pickstall's own social media." />
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <SocialContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function SocialContent({ searchParams }: Pick<PageProps<"/admin/social">, "searchParams">) {
  const [admin, raw] = await Promise.all([requireAdmin("social"), searchParams]);
  const tab: Tab = TABS.find((item) => item.value === one(raw.tab))?.value ?? "calendar";
  const view: View = VIEWS.find((item) => item === one(raw.view)) ?? "upcoming";
  const today = indiaToday();
  const data = await Promise.all([listSocialPosts(), listSocialStats(), listSocialTasks(), socialPeople(admin.role === "owner" ? admin.username : "Owner")]).catch(() => null);
  const me = admin.role === "owner" ? OWNER_ASSIGNEE : admin.id.slice("staff:".length);

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Social tabs" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
        {TABS.map((item) => (
          <Link
            key={item.value}
            href={withQuery(PATH, { tab: item.value === "calendar" ? undefined : item.value })}
            aria-current={item.value === tab ? "page" : undefined}
            className={cn("-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold whitespace-nowrap transition-colors", item.value === tab ? "border-blue text-blue" : "border-transparent text-mute hover:text-ink")}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {data === null ? (
        <Alert variant="error">
          <AlertDescription>Couldn&apos;t load the tracker. Refresh the page to try again.</AlertDescription>
        </Alert>
      ) : (
        <TabBody tab={tab} view={view} today={today} me={me} owner={admin.role === "owner"} posts={data[0]} stats={data[1]} tasks={data[2]} people={data[3]} />
      )}
    </div>
  );
}

function TabBody({ tab, view, today, me, owner, posts, stats, tasks, people }: { tab: Tab; view: View; today: string; me: string; owner: boolean; posts: SocialPostDoc[]; stats: SocialStatDoc[]; tasks: SocialTaskDoc[]; people: SocialPerson[] }) {
  const postOptions = posts.map((post) => ({ id: post._id, code: post.code, title: post.title }));
  const nameOf = (id: string | null) => (id ? (people.find((person) => person.id === id)?.name ?? "Removed user") : "Nobody yet");
  if (tab === "performance") return <PerformanceTab stats={stats} posts={posts} today={today} postOptions={postOptions} />;
  if (tab === "tasks") return <TasksTab tasks={tasks} posts={posts} today={today} people={people} nameOf={nameOf} postOptions={postOptions} />;
  if (tab === "dashboard") return <DashboardTab posts={posts} stats={stats} tasks={tasks} people={people} today={today} />;
  return <CalendarTab posts={posts} view={view} today={today} me={me} owner={owner} people={people} nameOf={nameOf} />;
}

// ---------------------------------------------------------------------------------------------
// Calendar

const OVERALL_BADGE: Record<OverallStatus, "live" | "danger" | "testMode" | "soon" | "draft"> = { done: "live", late: "danger", scheduled: "testMode", in_progress: "soon", todo: "draft" };
const PLATFORM_TONE: Record<PlatformStatus, string> = { posted: "text-mint", scheduled: "text-warning", ready: "text-blue", not_started: "text-mute", not_needed: "text-mute line-through" };

function nextCode(posts: SocialPostDoc[]): string {
  const numbers = posts.map((post) => /^R(\d+)$/.exec(post.code)?.[1]).filter(Boolean).map(Number);
  return `R${(numbers.length > 0 ? Math.max(...numbers) : 0) + 1}`;
}

function postForm(post: SocialPostDoc): PostFormState {
  return {
    code: post.code,
    postDate: post.postDate,
    postTime: post.postTime ?? "",
    title: post.title,
    type: post.type,
    theme: post.theme,
    videoFile: post.videoFile,
    assignee: post.assignee ?? "",
    prepareBy: post.prepareBy ?? "",
    platforms: post.platforms,
    caption: post.caption,
    captionX: post.captionX,
    links: { instagram: post.links.instagram ?? "", facebook: post.links.facebook ?? "", x: post.links.x ?? "", youtube: post.links.youtube ?? "" },
    approved: post.approved,
    notes: post.notes,
  };
}

function CalendarTab({ posts, view, today, me, owner, people, nameOf }: { posts: SocialPostDoc[]; view: View; today: string; me: string; owner: boolean; people: SocialPerson[]; nameOf: (id: string | null) => string }) {
  const rows = posts.map((post) => ({ post, status: overallStatus(post, today) }));
  const weekEnd = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  const shown = rows.filter(({ post, status }) => {
    if (view === "upcoming") return status !== "done";
    if (view === "week") return post.postDate >= today && post.postDate < weekEnd;
    if (view === "late") return status === "late";
    if (view === "mine") return post.assignee === me;
    return true;
  });
  const viewLabels: Record<View, string> = { upcoming: "Not done", week: "Next 7 days", late: "Late", mine: "Mine", everything: "All" };
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <FilterLinks label="Show" options={VIEWS.map((value) => ({ value: value === "upcoming" ? undefined : value, label: viewLabels[value] }))} current={view === "upcoming" ? undefined : view} href={(value) => withQuery(PATH, { view: value })} />
        <div className="flex flex-wrap items-start gap-2">
          {owner && <ImportTrackerButton />}
          <AddPostButton initial={blankPost(today, nextCode(posts))} people={people} />
        </div>
      </div>
      {posts.length === 0 ? (
        <EmptyState icon={CalendarDays} title="No posts planned yet">
          Add the first post{owner ? ", or import the posts from the Excel tracker" : ""}.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState icon={CalendarDays} title="Nothing here">
          No posts match this filter.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Post</TableHead>
                <TableHead>Assigned to</TableHead>
                {SOCIAL_PLATFORMS.map((platform) => (
                  <TableHead key={platform}>{SOCIAL_PLATFORM_LABELS[platform]}</TableHead>
                ))}
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map(({ post, status }) => (
                <TableRow key={post._id}>
                  <TableCell>
                    <PostDetails id={post._id} form={postForm(post)} people={people} today={today} />
                  </TableCell>
                  <TableCell className="text-sm whitespace-nowrap">
                    {weekdayOf(post.postDate)} {post.postDate.slice(5)}
                    <span className="block text-xs text-mute">{post.postTime ? `${post.postTime} IST` : "No time"}</span>
                  </TableCell>
                  <TableCell className="min-w-56">
                    <span className="font-medium">{post.title}</span>
                    <span className="block text-xs text-mute">
                      {CONTENT_TYPE_LABELS[post.type]} · {post.theme}
                      {post.videoFile ? ` · ${post.videoFile}` : ""}
                      {post.approved ? " · Approved" : ""}
                    </span>
                    {post.prepareBy && <span className={cn("block text-xs", post.prepareBy < today && status !== "done" ? "text-danger" : "text-mute")}>Prepare by {post.prepareBy}</span>}
                  </TableCell>
                  <TableCell className="text-sm whitespace-nowrap">{nameOf(post.assignee)}</TableCell>
                  {SOCIAL_PLATFORMS.map((platform) => {
                    const link = post.links[platform];
                    const label = PLATFORM_STATUS_LABELS[post.platforms[platform]];
                    return (
                      <TableCell key={platform} className={cn("text-sm whitespace-nowrap", PLATFORM_TONE[post.platforms[platform]])}>
                        {link ? (
                          <a href={link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                            {label}
                            <span className="sr-only"> (opens {SOCIAL_PLATFORM_LABELS[platform]})</span>
                          </a>
                        ) : (
                          label
                        )}
                      </TableCell>
                    );
                  })}
                  <TableCell>
                    <Badge variant={OVERALL_BADGE[status]}>{OVERALL_STATUS_LABELS[status]}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <PostMenu id={post._id} form={postForm(post)} people={people} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Performance

const percent = (value: number | null) => (value === null ? "–" : `${(value * 100).toFixed(1)}%`);
const number = (value: number) => value.toLocaleString("en-IN");

function statForm(stat: SocialStatDoc): StatFormState {
  return {
    postId: stat.postId,
    platform: stat.platform,
    checkedOn: stat.checkedOn,
    notes: stat.notes,
    views: String(stat.views),
    likes: String(stat.likes),
    comments: String(stat.comments),
    shares: String(stat.shares),
    saves: String(stat.saves),
    linkClicks: String(stat.linkClicks),
    newFollowers: String(stat.newFollowers),
  };
}

function PerformanceTab({ stats, posts, today, postOptions }: { stats: SocialStatDoc[]; posts: SocialPostDoc[]; today: string; postOptions: { id: string; code: string; title: string }[] }) {
  const postOf = new Map(posts.map((post) => [post._id, post]));
  return (
    <>
      <div className="flex justify-end">
        <AddStatButton initial={blankStat(today)} posts={postOptions} />
      </div>
      {stats.length === 0 ? (
        <EmptyState icon={LineChart} title="No numbers yet">
          About 7 days after a post goes up, add its views, likes and followers for each platform.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Post</TableHead>
                <TableHead>Platform</TableHead>
                <TableHead>Checked</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead className="text-right">Likes</TableHead>
                <TableHead className="text-right">Comments</TableHead>
                <TableHead className="text-right">Shares</TableHead>
                <TableHead className="text-right">Saves</TableHead>
                <TableHead className="text-right">Link clicks</TableHead>
                <TableHead className="text-right">New followers</TableHead>
                <TableHead className="text-right">Engagement</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.map((stat) => {
                const post = postOf.get(stat.postId);
                const label = `${post?.code ?? "Post"} on ${SOCIAL_PLATFORM_LABELS[stat.platform]}`;
                return (
                  <TableRow key={stat._id}>
                    <TableCell className="min-w-48">
                      <span className="font-mono text-sm font-semibold">{post?.code}</span> <span className="text-sm">{post?.title ?? "Deleted post"}</span>
                    </TableCell>
                    <TableCell className="text-sm">{SOCIAL_PLATFORM_LABELS[stat.platform]}</TableCell>
                    <TableCell className="text-sm whitespace-nowrap">{stat.checkedOn}</TableCell>
                    {(["views", "likes", "comments", "shares", "saves", "linkClicks", "newFollowers"] as const).map((key) => (
                      <TableCell key={key} className="text-right text-sm tabular-nums">
                        {number(stat[key])}
                      </TableCell>
                    ))}
                    <TableCell className="text-right text-sm font-semibold tabular-nums">{percent(engagementRate(stat))}</TableCell>
                    <TableCell className="text-right">
                      <StatMenu id={stat._id} label={label} form={statForm(stat)} posts={postOptions} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-sm text-mute">Engagement = (likes + comments + shares + saves) ÷ views.</p>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Tasks

function taskForm(task: SocialTaskDoc): TaskFormState {
  return { title: task.title, postId: task.postId ?? "", assignee: task.assignee ?? "", priority: task.priority, dueDate: task.dueDate ?? "", status: task.status, notes: task.notes };
}

function TasksTab({ tasks, posts, today, people, nameOf, postOptions }: { tasks: SocialTaskDoc[]; posts: SocialPostDoc[]; today: string; people: SocialPerson[]; nameOf: (id: string | null) => string; postOptions: { id: string; code: string; title: string }[] }) {
  const codeOf = new Map(posts.map((post) => [post._id, post.code]));
  const open = tasks.filter((task) => task.status !== "done");
  const done = tasks.filter((task) => task.status === "done");
  return (
    <>
      <div className="flex justify-end">
        <AddTaskButton posts={postOptions} people={people} />
      </div>
      {tasks.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No tasks yet">
          Add the jobs that aren&apos;t a single post: replying to comments, checking prices, filling in numbers.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Task</TableHead>
                <TableHead>Assigned to</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Late</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...open, ...done].map((task) => {
                const late = taskDaysLate(task, today);
                const code = task.postId ? codeOf.get(task.postId) : undefined;
                return (
                  <TableRow key={task._id} className={task.status === "done" ? "text-mute" : undefined}>
                    <TableCell className="min-w-64">
                      <span className="font-medium">{task.title}</span>
                      {(code || task.notes) && (
                        <span className="block text-xs text-mute">
                          {code ? `${code}${task.notes ? " · " : ""}` : ""}
                          {task.notes}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm whitespace-nowrap">{nameOf(task.assignee)}</TableCell>
                    <TableCell className="text-sm">{TASK_PRIORITY_LABELS[task.priority]}</TableCell>
                    <TableCell className="text-sm whitespace-nowrap">{task.dueDate ?? "–"}</TableCell>
                    <TableCell>
                      <Badge variant={task.status === "done" ? "live" : task.status === "review" ? "testMode" : task.status === "in_progress" ? "soon" : "draft"}>{TASK_STATUS_LABELS[task.status]}</Badge>
                    </TableCell>
                    <TableCell className={cn("text-sm whitespace-nowrap", late && task.status !== "done" && "font-semibold text-danger")}>{late ? `${late} ${late === 1 ? "day" : "days"}` : "–"}</TableCell>
                    <TableCell className="text-right">
                      <TaskMenu id={task._id} form={taskForm(task)} posts={postOptions} people={people} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Dashboard

function DashboardTab({ posts, stats, tasks, people, today }: { posts: SocialPostDoc[]; stats: SocialStatDoc[]; tasks: SocialTaskDoc[]; people: SocialPerson[]; today: string }) {
  const board = socialDashboard({ posts, stats, tasks, people }, today);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Posts planned" value={board.posts.total} />
        <Stat label="Done" value={board.posts.done} />
        <Stat label="Late" value={board.posts.late} />
        <Stat label="Next 7 days" value={board.posts.nextSevenDays} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Scheduled" value={board.posts.scheduled} />
        <Stat label="In progress" value={board.posts.in_progress} />
        <Stat label="To do" value={board.posts.todo} />
      </div>
      <DashCard title="By team member">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Team member</TableHead>
              <TableHead className="text-right">Posts assigned</TableHead>
              <TableHead className="text-right">Done</TableHead>
              <TableHead className="text-right">Late</TableHead>
              <TableHead className="text-right">Open tasks</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {board.people.map((person) => (
              <TableRow key={person.id}>
                <TableCell className="font-medium">{person.name}</TableCell>
                <TableCell className="text-right tabular-nums">{person.assigned}</TableCell>
                <TableCell className="text-right tabular-nums">{person.done}</TableCell>
                <TableCell className={cn("text-right tabular-nums", person.late > 0 && "font-semibold text-danger")}>{person.late}</TableCell>
                <TableCell className="text-right tabular-nums">{person.openTasks}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DashCard>
      <DashCard title="By platform">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Platform</TableHead>
              <TableHead className="text-right">Posted</TableHead>
              <TableHead className="text-right">Scheduled</TableHead>
              <TableHead className="text-right">Views</TableHead>
              <TableHead className="text-right">New followers</TableHead>
              <TableHead className="text-right">Engagement</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {board.platforms.map((row) => (
              <TableRow key={row.platform}>
                <TableCell className="font-medium">{SOCIAL_PLATFORM_LABELS[row.platform]}</TableCell>
                <TableCell className="text-right tabular-nums">{row.posted}</TableCell>
                <TableCell className="text-right tabular-nums">{row.scheduled}</TableCell>
                <TableCell className="text-right tabular-nums">{number(row.views)}</TableCell>
                <TableCell className="text-right tabular-nums">{number(row.newFollowers)}</TableCell>
                <TableCell className="text-right tabular-nums">{percent(row.engagement)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DashCard>
    </div>
  );
}

function DashCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-3">
      <h2 className="font-display text-h4">{title}</h2>
      <div className="overflow-x-auto">{children}</div>
    </Card>
  );
}

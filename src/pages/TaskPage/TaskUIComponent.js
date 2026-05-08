import { useEffect, useState } from "react";
import { ChevronLeft, Zap } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Badge } from "../../components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@radix-ui/react-tabs";
import { Progress } from "../../components/ui/progress";
import { useTelegram } from "../../reactContext/TelegramContext";
import { useNavigate } from "react-router-dom";
import { database } from "../../services/FirebaseConfig";
import { ref, onValue, update, get, set } from "firebase/database";

export default function TasksPage() {
  const { user, scores } = useTelegram();
  const navigate = useNavigate();

  const [tasks, setTasks] = useState({});
  const [userTasks, setUserTasks] = useState({});

  const userTasksRef = ref(database, `connections/${user.id}/tasks`);
  const userScoreRef = ref(database, `users/${user.id}/Score`);

  useEffect(() => {
    onValue(ref(database, "tasks"), s => setTasks(s.val() || {}));
    onValue(userTasksRef, s => setUserTasks(s.val() || {}));
  }, [user.id]);

  // Check for task resets based on resetPolicy
  useEffect(() => {
    if (!userTasks) return;

    const now = Date.now();
    const updates = {};
    let hasUpdates = false;

    Object.entries(userTasks).forEach(([category, categoryTasks]) => {
      Object.entries(categoryTasks).forEach(([taskId, taskData]) => {
        if (taskData?.claimed && taskData?.claimedAt) {
          // Find the task definition to check resetPolicy
          // (We search in 'tasks' state, which is grouped by category)
          const taskDef = tasks[category]?.[taskId];
          if (!taskDef) return;

          const policy = taskDef.resetPolicy;
          const hoursPassed = (now - taskData.claimedAt) / (1000 * 60 * 60);

          if (policy === 'daily' && hoursPassed >= 24) {
            updates[`connections/${user.id}/tasks/${category}/${taskId}`] = null;
            hasUpdates = true;
          } else if (policy === 'weekly' && hoursPassed >= 168) { // 7 days
            updates[`connections/${user.id}/tasks/${category}/${taskId}`] = null;
            hasUpdates = true;
          }
        }
      });
    });

    if (hasUpdates) {
      update(ref(database), updates);
    }
  }, [userTasks, user.id, tasks]);

  const claimReward = async (category, taskId, task) => {
    const xp = Number(task.xp);
    const snap = await get(userScoreRef);
    const s = snap.val() || {};

    const updates = {
      task_score: Number(s.task_score || 0) + xp,
      total_score: Number(s.total_score || 0) + xp,
      weekly_score: Number(s.weekly_score || 0) + xp // Track weekly points
    };

    if (task.type === "news") updates.news_score = Number(s.news_score || 0) + xp;
    if (task.type === "game") updates.game_score = Number(s.game_score || 0) + xp;
    if (task.type === "partnership") updates.network_score = Number(s.network_score || 0) + xp;

    await update(userScoreRef, updates);

    // --- Update Weekly Meta Task: "Collect X Points" ---
    // We update ANY weekly meta task that tracks points (heuristic: target > 7 usually implies points, or specific naming)
    // A better way is to iterate weekly tasks and check. 
    // Ideally we would have a 'metaType' field. For now, we update tasks where we can infer intent.
    const weeklyTasksRef = ref(database, `tasks/weekly`);
    const weeklySnap = await get(weeklyTasksRef);
    const weeklyTasks = weeklySnap.val() || {};

    for (const [wId, wTask] of Object.entries(weeklyTasks)) {
      if (wTask.type === 'meta' && wTask.target > 7) { // Heuristic: Points task
        // We can use the just-updated weekly_score
        const newWeeklyScore = updates.weekly_score;
        await update(ref(database, `connections/${user.id}/tasks/weekly/${wId}`), {
          progress: newWeeklyScore,
          completed: newWeeklyScore >= wTask.target
        });
      }
    }

    // --- Update Weekly Meta Task: "Complete All Daily Tasks" ---
    // Only check this if we just claimed a DAILY task
    if (category === 'daily') {
      const allDailyTasksRef = ref(database, `tasks/daily`);
      const userDailyTasksRef = ref(database, `connections/${user.id}/tasks/daily`);

      const [allDailySnap, userDailySnap] = await Promise.all([
        get(allDailyTasksRef),
        get(userDailyTasksRef)
      ]);

      const allDaily = allDailySnap.val() || {};
      const userDaily = userDailySnap.val() || {};

      // Check if ALL daily tasks are completed
      // Note: We just claimed 'taskId', so userDaily might be stale for this specific task if we didn't update it yet.
      // But wait, 'claimReward' is called AFTER 'completed' is true in the UI logic?
      // Actually, 'completed' means the ACTION is done. created 'claimed' means REWARD taken.
      // The requirement is "Complete all daily tasks", usually implies "Do the action".
      // Use 'completed' status.
      // We need to ensure the CURRENT task is counted as completed. 
      // In our partial logic, 'completed' is set by the action (News/Game apps). 
      // So checking userDaily is safe.

      const allCompleted = Object.keys(allDaily).every(k => {
        // For the current task 'taskId', we know it's completed (otherwise we can't claim).
        // For others, check DB.
        if (k === taskId) return true;
        return userDaily[k]?.completed;
      });

      if (allCompleted) {
        // Check if we already counted this day
        const metaRef = ref(database, `users/${user.id}/meta/lastDailyBundleDate`);
        const metaSnap = await get(metaRef);
        const lastDate = metaSnap.val();

        const today = new Date().toDateString(); // Simple day check

        if (lastDate !== today) {
          // Increment any weekly meta task that tracks DAYS (target <= 7)
          for (const [wId, wTask] of Object.entries(weeklyTasks)) {
            if (wTask.type === 'meta' && wTask.target <= 7) {
              const userTaskRef = ref(database, `connections/${user.id}/tasks/weekly/${wId}`);
              const userTaskSnap = await get(userTaskRef);
              const currentDays = userTaskSnap.val()?.progress || 0;
              const newDays = currentDays + 1;

              await update(userTaskRef, {
                progress: newDays,
                completed: newDays >= wTask.target
              });
            }
          }
          // Mark today as counted
          await set(metaRef, today);
        }
      }
    }

    // Handle Task Completion & Reset (Standard Logic)
    const taskStatusRef = ref(database, `connections/${user.id}/tasks/${category}/${taskId}`);

    if (task.resetPolicy === 'repeatable') {
      // Reset immediately to allow claiming again
      await update(taskStatusRef, {
        progress: 0,
        completed: false,
        claimed: false,
        lastUpdated: Date.now()
      });
    } else {
      // Mark as claimed with timestamp
      await update(taskStatusRef, {
        claimed: true, // Only set claimed
        claimedAt: Date.now()
      });
    }
  };

  const startTask = (task) => {
    if (task.type === "news") navigate("/news");
    else if (task.type === "game") navigate("/game");
    else if (task.type === "partnership") navigate("/network");
    else if (task.url) window.open(task.url, "_blank");
  };

  const getFilteredTasks = (tab) => {
    const allTasks = Object.entries(tasks).flatMap(([category, catTasks]) =>
      Object.entries(catTasks || {}).map(([id, task]) => ({
        id,
        category,
        ...task,
      }))
    );

    switch (tab) {
      case "daily":
        return allTasks.filter(t => t.category === "daily");

      case "weekly":
        return allTasks.filter(t => t.category === "weekly");

      case "achievements":
        return allTasks.filter(t => t.category === "achievements");

      case "normal": // Added 'normal' case if needed, or map 'all' to it
        // If you have a tab specifically for 'normal' tasks without filtering by type, 
        // though the request specifies type-based tabs for normal tasks.
        return allTasks.filter(t => t.category === "normal");

      case "social":
        return allTasks.filter(
          t => t.category === "normal" && t.type === "social"
        );

      case "partnership":
        return allTasks.filter(
          t => t.category === "normal" && t.type === "partnership"
        );

      case "misc":
        return allTasks.filter(
          t => t.category === "normal" && t.type === "misc"
        );

      case "watch":
        return allTasks.filter(
          t => t.category === "normal" && t.type === "watch"
        );

      case "all":
      default:
        return allTasks;
    }
  };

  const renderTasksByTab = (tab) =>
    getFilteredTasks(tab).map((task) => {
      const userTaskData = userTasks?.[task.category]?.[task.id];
      const progress = userTaskData?.progress || 0;
      const completed = userTaskData?.completed;
      const claimed = userTaskData?.claimed;
      const isMeta = task.type === 'meta';
      const isAchievement = task.category === 'achievements';

      return (
        <Card key={`${task.category}-${task.id}`} className="bg-white/10 mb-3">
          <CardContent className="p-4">
            <div className="flex justify-between">
              <div>
                <h3 className="text-white">{task.title}</h3>
                <p className="text-white/70 text-xs">{task.description}</p>
              </div>
              <Badge>+{task.xp} XP</Badge>
            </div>

            <Progress value={(progress / task.target) * 100} className="mt-3" />

            {(isMeta || isAchievement) && !completed && (
              <p className="text-white/60 text-xs mt-2 text-center">
                {progress} / {task.target} completed
              </p>
            )}

            {claimed ? (
              <Button className="mt-3 w-full" disabled>
                {task.resetPolicy === 'daily' ? "Come back tomorrow" :
                  task.resetPolicy === 'weekly' ? "Come back next week" :
                    "Completed"}
              </Button>
            ) : completed ? (
              <Button
                className="mt-3 w-full bg-green-500 hover:bg-green-600"
                onClick={() => claimReward(task.category, task.id, task)}
              >
                Claim Reward
              </Button>
            ) : (
              !isMeta && !isAchievement && (
                <Button className="mt-3 w-full" onClick={() => startTask(task)}>
                  Start Task
                </Button>
              )
            )}
          </CardContent>
        </Card>
      );
    });

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-600 to-pink-600">
      <header className="p-4 flex justify-between">
        <Button variant="ghost" onClick={() => navigate("/")}>
          <ChevronLeft />
        </Button>
        <div className="text-white flex items-center gap-1">
          {scores?.task_score || 0}
          <Zap className="text-amber-300" />
        </div>
      </header>

      <main className="p-4">
        <div className="mb-4 bg-white/10 p-4 rounded">
          <p className="text-white">Your Task Score</p>
          <p className="text-2xl text-white">
            {scores?.task_score || 0} XP
          </p>
        </div>

        <Tabs defaultValue="all">
          <TabsList className="flex flex-wrap gap-2 mb-4 bg-transparent h-auto">
            <TabsTrigger value="all" className="data-[state=active]:bg-white/20 text-white">All</TabsTrigger>
            <TabsTrigger value="daily" className="data-[state=active]:bg-white/20 text-white">Daily</TabsTrigger>
            <TabsTrigger value="weekly" className="data-[state=active]:bg-white/20 text-white">Weekly</TabsTrigger>
            <TabsTrigger value="achievements" className="data-[state=active]:bg-white/20 text-white">Achievements</TabsTrigger>
            <TabsTrigger value="social" className="data-[state=active]:bg-white/20 text-white">Social</TabsTrigger>
            <TabsTrigger value="partnership" className="data-[state=active]:bg-white/20 text-white">Partnership</TabsTrigger>
            <TabsTrigger value="misc" className="data-[state=active]:bg-white/20 text-white">Misc</TabsTrigger>
            <TabsTrigger value="watch" className="data-[state=active]:bg-white/20 text-white">Watch</TabsTrigger>
          </TabsList>

          <TabsContent value="all">{renderTasksByTab("all")}</TabsContent>
          <TabsContent value="daily">{renderTasksByTab("daily")}</TabsContent>
          <TabsContent value="weekly">{renderTasksByTab("weekly")}</TabsContent>
          <TabsContent value="achievements">{renderTasksByTab("achievements")}</TabsContent>
          <TabsContent value="social">{renderTasksByTab("social")}</TabsContent>
          <TabsContent value="partnership">{renderTasksByTab("partnership")}</TabsContent>
          <TabsContent value="misc">{renderTasksByTab("misc")}</TabsContent>
          <TabsContent value="watch">{renderTasksByTab("watch")}</TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

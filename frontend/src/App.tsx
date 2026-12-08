
import { useState } from "react";
import { AppProvider, useApp } from "./store";
import { Layout } from "./components/Layout";
import { Login } from "./components/Login";
import { Builder } from "./features/Builder";
import { Activities } from "./features/Activities";
import { Student } from "./features/Student";
import { normaliseActivity } from "./utils";

function AppInner() {
  const { teacher, setActivity, setVideo } = useApp();
  const [page, setPage] = useState<"builder" | "activities">("builder");

  if (!teacher) {
    return (
      <Layout
        onActivities={() => {}}
        onNew={() => setPage("builder")}
      >
        <Login />
      </Layout>
    );
  }

  function newActivity() {
    setActivity({
      name: "Untitled Activity",
      videoUrl: "",
      videoMode: null,
      sentences: [],
      tags: [],
      originalTranscript: null,
    });
    setVideo(null);
    setPage("builder");
  }

  async function openActivity(id: string) {
    try {
      const raw = await (await import("./api")).api.loadActivity(
        teacher!.id,
        id
      );

      setActivity(normaliseActivity(raw) as any);

      setVideo(
        raw.videoUrl
          ? {
              source: (raw.videoMode || "url") as any,
              directUrl: raw.videoUrl,
              playbackUrl: raw.videoUrl,
              youtubeVideoId: raw.youtubeVideoId || undefined,
            }
          : null
      );

      setPage("builder");
    } catch (e) {
      alert(e instanceof Error ? e.message : "Could not open activity");
    }
  }

  return (
    <Layout
      onActivities={() => setPage("activities")}
      onNew={newActivity}
    >
      {page === "builder" && <Builder />}

      {page === "activities" && (
        <Activities onOpen={openActivity} onNew={newActivity} />
      )}
    </Layout>
  );
}

export default function App() {
  const params = new URLSearchParams(location.search);
  const student = params.get("student") === "1" || !!params.get("id");
  const lessonId = params.get("id") || undefined;

  return (
    <AppProvider>
      {student ? (
        <Layout onActivities={() => {}} onNew={() => {}}>
          <Student lessonId={lessonId} />
        </Layout>
      ) : (
        <AppInner />
      )}
    </AppProvider>
  );
}

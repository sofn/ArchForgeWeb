import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";
import { useAuthStore } from "@/stores/authStore";
import { usePreferencesStore } from "@/stores/preferencesStore";

describe("Zustand stores & i18n", () => {
  it("manages auth session without storing tokens", () => {
    useAuthStore.getState().setSession({
      userId: 7,
      username: "alice",
      nickname: "Alice",
      avatar: "",
    });
    expect(useAuthStore.getState().authenticated).toBe(true);
    expect(useAuthStore.getState().user?.username).toBe("alice");

    useAuthStore.getState().clearSession();
    expect(useAuthStore.getState().authenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("updates UI preferences in Zustand store", () => {
    usePreferencesStore.getState().setArticlesViewMode("table");
    usePreferencesStore.getState().setEditorLayout("preview");
    expect(usePreferencesStore.getState().articlesViewMode).toBe("table");
    expect(usePreferencesStore.getState().editorLayout).toBe("preview");
  });

  it("translates en/zh catalogs with parameter interpolation", () => {
    expect(translate("en", "articles.title")).toBe("All Articles");
    expect(translate("zh", "articles.title")).toBe("全部文章");
    expect(translate("en", "common.rows", { count: 42 })).toBe("42 rows");
    expect(translate("zh", "common.rows", { count: 42 })).toBe("共 42 条");
  });
});

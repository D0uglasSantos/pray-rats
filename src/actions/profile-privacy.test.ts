import { beforeEach, describe, expect, it, vi } from "vitest";
import { getGroupMembers } from "@/actions/groups";
import { getProfile } from "@/actions/profile";

const { from, select, eq, single, order } = vi.hoisted(() => {
  const single = vi.fn();
  const order = vi.fn();
  const eq = vi.fn(() => ({ single, order }));
  const select = vi.fn(() => ({ eq }));
  return { from: vi.fn(() => ({ select })), select, eq, single, order };
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from }),
}));
vi.mock("@/lib/group-notification-fanout", () => ({ scheduleGroupNotifications: vi.fn() }));

describe("campos de perfil expostos na Web", () => {
  beforeEach(() => vi.clearAllMocks());

  it("consulta apenas os campos de exibição no perfil", async () => {
    const profile = { id: "person-1", name: "Pessoa", avatar_url: null, bio: "Sobre mim" };
    single.mockResolvedValue({ data: profile });

    await expect(getProfile(profile.id)).resolves.toEqual(profile);
    expect(from).toHaveBeenCalledWith("profiles");
    expect(select).toHaveBeenCalledWith("id, name, avatar_url, bio");
    expect(eq).toHaveBeenCalledWith("id", profile.id);
  });

  it("lista integrantes sem solicitar e-mail nem demais campos de perfil", async () => {
    const member = {
      id: "membership-1",
      user_id: "person-1",
      role: "member",
      profile: { id: "person-1", name: "Pessoa", avatar_url: null },
    };
    order.mockResolvedValue({ data: [{ ...member, profile: [member.profile] }], error: null });

    await expect(getGroupMembers("group-1")).resolves.toEqual([member]);
    expect(from).toHaveBeenCalledWith("group_members");
    expect(select).toHaveBeenCalledWith("id, group_id, user_id, role, joined_at, profile:profiles(id, name, avatar_url)");
    expect(eq).toHaveBeenCalledWith("group_id", "group-1");
  });
});

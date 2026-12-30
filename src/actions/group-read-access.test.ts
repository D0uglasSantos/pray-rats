import { beforeEach, describe, expect, it, vi } from "vitest";
import { getFeedCheckins } from "@/actions/checkins";
import { getGroupStats } from "@/actions/groups";
import { getRanking } from "@/actions/profile";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  cachedFeed: vi.fn(),
  cachedRanking: vi.fn(),
  cachedTotal: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser }, from: mocks.from }),
}));
vi.mock("@/lib/cached-group-data", () => ({
  getCachedFeedFirstPage: mocks.cachedFeed,
  getCachedRankingTop: mocks.cachedRanking,
  getCachedGroupTotalCheckins: mocks.cachedTotal,
}));
vi.mock("@/lib/group-notification-fanout", () => ({
  scheduleGroupNotifications: vi.fn(),
}));

const groupId = "group-1";
const user = { id: "member-1" };
const emptyFeed = { items: [], hasMore: false, nextCursor: null };
const emptyStats = { totalCheckins: 0, avgCheckinsPerDay: 0 };
const rankingEntry = {
  group_id: groupId,
  user_id: user.id,
  name: "Membro",
  avatar_url: null,
  total_points: 30,
  total_checkins: 3,
  rank_position: 1,
};

async function expectGroupReadsDenied() {
  await expect(getFeedCheckins(groupId)).resolves.toEqual(emptyFeed);
  await expect(getRanking(groupId)).resolves.toEqual([]);
  await expect(getGroupStats(groupId, null)).resolves.toEqual(emptyStats);
  expect(mocks.cachedFeed).not.toHaveBeenCalled();
  expect(mocks.cachedRanking).not.toHaveBeenCalled();
  expect(mocks.cachedTotal).not.toHaveBeenCalled();
}

describe("controle de acesso das leituras de grupo", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user }, error: null });
    const membership = { select: mocks.select, eq: mocks.eq, maybeSingle: mocks.maybeSingle };
    mocks.from.mockReturnValue(membership);
    mocks.select.mockReturnValue(membership);
    mocks.eq.mockReturnValue(membership);
    mocks.maybeSingle.mockResolvedValue({ data: { user_id: user.id }, error: null });
    mocks.cachedFeed.mockResolvedValue({ ...emptyFeed, hasMore: true });
    mocks.cachedRanking.mockResolvedValue([rankingEntry]);
    mocks.cachedTotal.mockResolvedValue(3);
  });

  it("não consulta membership nem dados de grupo sem sessão", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expectGroupReadsDenied();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("não confia no usuário se a autenticação falhar", async () => {
    mocks.getUser.mockResolvedValue({ data: { user }, error: new Error("Auth indisponível") });

    await expectGroupReadsDenied();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("bloqueia um usuário autenticado que não faz parte do grupo", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });

    await expectGroupReadsDenied();
    expect(mocks.from.mock.calls).toEqual(Array.from({ length: 3 }, () => ["group_members"]));
  });

  it("verifica membership também na paginação do feed", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(
      getFeedCheckins(groupId, { id: "checkin-1", checked_in_at: "2026-12-29T12:00:00Z" }),
    ).resolves.toEqual(emptyFeed);
    expect(mocks.cachedFeed).not.toHaveBeenCalled();
    expect(mocks.from.mock.calls).toEqual([["group_members"]]);
  });

  it("bloqueia quando a verificação de membership retorna erro", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { user_id: user.id }, error: new Error("Consulta falhou") });

    await expectGroupReadsDenied();
    expect(mocks.from.mock.calls).toEqual(Array.from({ length: 3 }, () => ["group_members"]));
  });

  it("preserva o feed, a posição no ranking e as estatísticas para o membro", async () => {
    await expect(getFeedCheckins(groupId)).resolves.toEqual({ ...emptyFeed, hasMore: true });
    await expect(getRanking(groupId, "general", { currentUserId: user.id })).resolves.toEqual([rankingEntry]);
    await expect(getGroupStats(groupId, null)).resolves.toEqual({ totalCheckins: 3, avgCheckinsPerDay: 3 });
    expect(mocks.eq.mock.calls).toEqual(
      Array.from({ length: 3 }, () => [["group_id", groupId], ["user_id", user.id]]).flat(),
    );
  });

  it("não busca uma posição adicional para um ID diferente do usuário da sessão", async () => {
    await expect(getRanking(groupId, "general", { currentUserId: "another-user" })).resolves.toEqual([rankingEntry]);
    expect(mocks.from.mock.calls).toEqual([["group_members"]]);
  });

  it("mantém a posição do próprio usuário quando ele está fora do top", async () => {
    const top = [{ ...rankingEntry, user_id: "leader", total_points: 40 }];
    mocks.cachedRanking.mockResolvedValue(top);
    const getEntry = vi.fn().mockResolvedValue({ data: rankingEntry });
    const ownEntry = { select: vi.fn(), eq: vi.fn(), maybeSingle: getEntry };
    ownEntry.select.mockReturnValue(ownEntry);
    ownEntry.eq.mockReturnValue(ownEntry);
    const countHigher = vi.fn().mockResolvedValue({ count: 5 });
    const rankCount = { select: vi.fn(), eq: vi.fn(), gt: countHigher };
    rankCount.select.mockReturnValue(rankCount);
    rankCount.eq.mockReturnValue(rankCount);
    mocks.from.mockReturnValueOnce({ select: mocks.select })
      .mockReturnValueOnce(ownEntry)
      .mockReturnValueOnce(rankCount);

    await expect(getRanking(groupId, "general", { currentUserId: user.id })).resolves.toEqual([
      ...top,
      { ...rankingEntry, rank_position: 6 },
    ]);
    expect(ownEntry.eq).toHaveBeenCalledWith("user_id", user.id);
  });
});

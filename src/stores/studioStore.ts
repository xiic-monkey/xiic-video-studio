import { create } from 'zustand';
import type { BoardDoc, StudioProject, StyleGuide } from '../domain/types';
import {
  deleteBoard as deleteBoardCommand,
  deleteStudioProject,
  listBoards,
  listStudioProjects,
  loadBoard,
  saveBoard,
  saveStudioProject,
} from '../services/tauri';
import { createEmptyBoard, createStudioProject } from '../app/factories';
import { invalidateTextCache } from '../run/controller';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 上次打开的项目与画布。
 *
 * 存在 localStorage 而不是数据库：这是一次性的界面偏好，不需要进工程数据，
 * 也不该跟着项目导出走。读不到就退回「第一个项目 / 第一张画布」。
 */
const LAST_OPENED_KEY = 'frameforge.lastOpened';

interface LastOpened {
  projectId?: string;
  boardId?: string;
}

function readLastOpened(): LastOpened {
  try {
    const raw = window.localStorage.getItem(LAST_OPENED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LastOpened;
    return typeof parsed === 'object' && parsed ? parsed : {};
  } catch {
    return {};
  }
}

function writeLastOpened(value: LastOpened): void {
  try {
    window.localStorage.setItem(LAST_OPENED_KEY, JSON.stringify(value));
  } catch {
    // 隐私模式或存储不可用时忽略：只是少了个记忆功能，不该阻断主流程。
  }
}

interface StudioState {
  booted: boolean;
  loading: boolean;
  projects: StudioProject[];
  boards: BoardDoc[];
  currentProjectId?: string;
  currentBoardId?: string;
  error?: string;
  legacyImportOpen: boolean;
  boot(force?: boolean): Promise<void>;
  createProject(name: string, aspectRatio: StudioProject['aspectRatio']): Promise<StudioProject>;
  selectProject(projectId: string): Promise<void>;
  createBoard(name: string): Promise<BoardDoc | undefined>;
  selectBoard(boardId: string): Promise<BoardDoc | undefined>;
  removeBoard(boardId: string): Promise<void>;
  /** 删除项目及其全部画布、制作数据与资产关联。 */
  removeProject(projectId: string): Promise<void>;
  /**
   * 改项目的风格设置。
   *
   * 版本号每次 +1：缓存键里含 styleGuideVersion，风格一改，
   * 已经跑过的节点就该被判成「结果已过期」，而不是继续用旧风格的产物。
   */
  updateStyleGuide(patch: Partial<StyleGuide>): Promise<void>;
  openLegacyImport(): void;
  closeLegacyImport(): void;
  setError(message?: string): void;
}

/** selectProject 的请求序号：快速切项目时只接受最新一次 listBoards 的结果。 */
let selectProjectRequestId = 0;

export const useStudioStore = create<StudioState>((set, get) => ({
  booted: false,
  loading: false,
  projects: [],
  boards: [],
  legacyImportOpen: false,

  async boot(force) {
    if (!force && (get().booted || get().loading)) return;
    set({ loading: true, error: undefined });
    try {
      const projects = await listStudioProjects();
      const last = readLastOpened();
      // 上次打开的项目可能已被删除：找不到就退回第一个项目。
      const currentProjectId = projects.some((item) => item.id === last.projectId)
        ? last.projectId
        : projects[0]?.id;
      const boards = currentProjectId ? await listBoards(currentProjectId) : [];
      const currentBoardId = boards.some((item) => item.id === last.boardId)
        ? last.boardId
        : boards[0]?.id;
      set({
        booted: true,
        loading: false,
        projects,
        boards,
        currentProjectId,
        currentBoardId,
      });
      writeLastOpened({ projectId: currentProjectId, boardId: currentBoardId });
    } catch (error) {
      set({ booted: true, loading: false, error: messageOf(error) });
    }
  },

  async createProject(name, aspectRatio) {
    const project = createStudioProject(name, aspectRatio);
    await saveStudioProject(project);
    const board = createEmptyBoard(project.id);
    const savedBoard = { ...board, revision: (await saveBoard(board)).revision };
    set((state) => ({
      projects: [project, ...state.projects],
      boards: [savedBoard],
      currentProjectId: project.id,
      currentBoardId: savedBoard.id,
      error: undefined,
    }));
    writeLastOpened({ projectId: project.id, boardId: savedBoard.id });
    return project;
  },

  async selectProject(projectId) {
    const requestId = ++selectProjectRequestId;
    set({ loading: true, error: undefined });
    try {
      const boards = await listBoards(projectId);
      // 期间又切了别的项目：这次响应已过期，丢弃，不能覆盖新项目的画布列表。
      if (requestId !== selectProjectRequestId) return;
      const last = readLastOpened();
      const currentBoardId = boards.some((item) => item.id === last.boardId)
        ? last.boardId
        : boards[0]?.id;
      set({
        loading: false,
        currentProjectId: projectId,
        boards,
        currentBoardId,
      });
      writeLastOpened({ projectId, boardId: currentBoardId });
      // 切项目后旧项目的文本缓存不再有用：留着会在新项目里读到别的工程的内容。
      invalidateTextCache();
    } catch (error) {
      if (requestId !== selectProjectRequestId) return;
      set({ loading: false, error: messageOf(error) });
    }
  },

  async createBoard(name) {
    const projectId = get().currentProjectId;
    if (!projectId) return undefined;
    const board = createEmptyBoard(projectId, name.trim() || '未命名画布');
    const savedBoard = { ...board, revision: (await saveBoard(board)).revision };
    set((state) => ({
      boards: [savedBoard, ...state.boards],
      currentBoardId: savedBoard.id,
      error: undefined,
    }));
    writeLastOpened({ projectId, boardId: savedBoard.id });
    return savedBoard;
  },

  async selectBoard(boardId) {
    const board = await loadBoard(boardId);
    if (!board) {
      set({ error: '画布不存在或已被删除' });
      return undefined;
    }
    set((state) => ({
      currentBoardId: boardId,
      boards: state.boards.map((item) => (item.id === boardId ? board : item)),
      error: undefined,
    }));
    writeLastOpened({ projectId: get().currentProjectId, boardId });
    return board;
  },

  async removeBoard(boardId) {
    await deleteBoardCommand(boardId);
    // await 之后再取最新 state：删除期间并发新增/删除的画布不能被旧快照覆盖。
    const state = get();
    const boards = state.boards.filter((board) => board.id !== boardId);
    const currentBoardId = state.currentBoardId === boardId ? boards[0]?.id : state.currentBoardId;
    set({
      boards,
      currentBoardId,
      error: undefined,
    });
    writeLastOpened({ projectId: state.currentProjectId, boardId: currentBoardId });
  },

  async removeProject(projectId) {
    await deleteStudioProject(projectId);
    // 删除期间可能有并发删除/切换：基于最新 state 决定下一个项目。
    const state = get();
    if (state.currentProjectId !== projectId) {
      set({
        projects: state.projects.filter((project) => project.id !== projectId),
        error: undefined,
      });
      writeLastOpened({ projectId: state.currentProjectId, boardId: state.currentBoardId });
      return;
    }
    const projects = state.projects.filter((project) => project.id !== projectId);
    let targetId = projects[0]?.id;
    let boards = targetId ? await listBoards(targetId) : [];
    // await 期间列表可能又变了（例如目标项目被删掉）：重读 state，目标变了最多再取一次。
    const latest = get();
    if (latest.currentProjectId !== projectId) {
      set({
        projects: latest.projects.filter((project) => project.id !== projectId),
        error: undefined,
      });
      writeLastOpened({ projectId: latest.currentProjectId, boardId: latest.currentBoardId });
      return;
    }
    const latestProjects = latest.projects.filter((project) => project.id !== projectId);
    const latestTargetId = latestProjects[0]?.id;
    if (latestTargetId !== targetId) {
      targetId = latestTargetId;
      boards = targetId ? await listBoards(targetId) : [];
    }
    set({
      projects: latestProjects,
      boards: targetId ? boards : [],
      currentProjectId: targetId,
      currentBoardId: targetId ? boards[0]?.id : undefined,
      error: undefined,
    });
    writeLastOpened({ projectId: targetId, boardId: targetId ? boards[0]?.id : undefined });
  },

  /**
   * 改项目的风格设置。
   *
   * 版本号每次 +1：缓存键里含 styleGuideVersion，风格一改，
   * 已经跑过的节点就该被判成「结果已过期」，而不是继续用旧风格的产物。
   */
  async updateStyleGuide(patch) {
    const state = get();
    const project = state.projects.find((item) => item.id === state.currentProjectId);
    if (!project) return;
    const next: StudioProject = {
      ...project,
      styleGuide: { ...project.styleGuide, ...patch, version: project.styleGuide.version + 1 },
      updatedAt: new Date().toISOString(),
    };
    await saveStudioProject(next);
    set({ projects: state.projects.map((item) => (item.id === next.id ? next : item)) });
  },

  openLegacyImport() {
    set({ legacyImportOpen: true });
  },

  closeLegacyImport() {
    set({ legacyImportOpen: false });
  },

  setError(message) {
    set({ error: message });
  },
}));

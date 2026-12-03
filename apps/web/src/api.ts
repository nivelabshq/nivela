import {
  ADMIN_HEADER,
  GRADING_FAILED,
  TOKEN_HEADER,
  type ActiveRoom,
  type AdminExercise,
  type ApiError,
  type CreateRoom,
  type PublicRoom,
  type RoomAnswer,
  type RoomPhase,
  type Avatar,
  type DetailedGrading,
  type Level,
  type PlacementAnswerSubmitted,
  type Profile,
  type PublicPlacementState,
  type PublicSession,
  type SessionAnswerSubmitted,
  type StudentCreated,
  type SubmitAnswer,
  type World,
} from '@nivela/shared';
import { getToken } from './identity';

const BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4712';

/** Failed API call. `message` is in Spanish, ready to show to the student. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    /** HTTP status, or `0` when the request never reached the server. */
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }

  /** HU-02, scenario 3: the text is kept and the student can retry. */
  get isGradingFailure() {
    return this.code === GRADING_FAILED;
  }

  get isOffline() {
    return this.status === 0;
  }
}

/**
 * Calls the API with the device token and, for team endpoints, the admin token.
 *
 * @throws {@link ApiRequestError} on network failure or non-2xx response.
 */
async function request<T>(path: string, init: RequestInit & { admin?: string } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  const token = getToken();
  if (token) headers.set(TOKEN_HEADER, token);
  if (init.admin) headers.set(ADMIN_HEADER, init.admin);

  let response: Response;
  try {
    response = await fetch(BASE_URL + path, { ...init, headers });
  } catch {
    throw new ApiRequestError('Sin conexión. Revisa tu internet y vuelve a intentarlo: tu texto no se pierde.', 0);
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as Partial<ApiError>;
    throw new ApiRequestError(body.message ?? `Error ${response.status}`, response.status, body.code);
  }
  const contentType = response.headers.get('Content-Type') ?? '';
  return (contentType.includes('application/json') ? response.json() : response.text()) as Promise<T>;
}

const post = <T>(path: string, body?: unknown, admin?: string) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}), ...(admin ? { admin } : {}) });

/** Typed client for every API endpoint. */
export const api = {
  createStudent: (nickname: string, avatar: Avatar) => post<StudentCreated>('/students', { nickname, avatar }),
  profile: () => request<Profile>('/me'),
  updateAvatar: (avatar: Avatar) => request<Profile>('/me/avatar', { method: 'PATCH', body: JSON.stringify({ avatar }) }),

  placement: (world: World) => post<PublicPlacementState>(`/worlds/${world}/placement`),
  answerPlacement: (world: World, body: SubmitAnswer) => post<PlacementAnswerSubmitted>(`/worlds/${world}/placement/answers`, body),

  startSession: (world: World, level: Level) => post<PublicSession>(`/worlds/${world}/levels/${level}/sessions`),
  session: (id: string) => request<PublicSession>(`/sessions/${id}`),
  answerSession: (id: string, body: SubmitAnswer) => post<SessionAnswerSubmitted>(`/sessions/${id}/answers`, body),

  rooms: {
    create: (body: CreateRoom) => post<PublicRoom>('/rooms', body),
    join: (code: string) => post<PublicRoom>(`/rooms/${encodeURIComponent(code)}/join`),
    /** The unfinished room the student is in, if any (the API answers an empty body for none). */
    active: async (): Promise<ActiveRoom> => (await request<ActiveRoom | ''>('/rooms/active')) || null,
    get: (code: string) => request<PublicRoom>(`/rooms/${encodeURIComponent(code)}`),
    answer: (code: string, body: RoomAnswer) => post<PublicRoom>(`/rooms/${encodeURIComponent(code)}/answers`, body),
    advance: (code: string, from: RoomPhase) => post<PublicRoom>(`/rooms/${encodeURIComponent(code)}/advance`, { from }),
    finish: (code: string) => post<PublicRoom>(`/rooms/${encodeURIComponent(code)}/finish`),
    /** Server-sent events of the room; they carry no data, only "it changed". */
    eventsUrl: (code: string) => `${BASE_URL}/rooms/${encodeURIComponent(code)}/events`,
  },

  admin: {
    exercises: (key: string) => request<AdminExercise[]>('/admin/exercises', { admin: key }),
    grade: (key: string, exerciseId: string, answer: string) => post<DetailedGrading>('/admin/grade', { exerciseId, answer }, key),
    attemptsCsv: (key: string) => request<string>('/admin/attempts.csv', { admin: key }),
  },
};

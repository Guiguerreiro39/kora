export interface AuthUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthSession {
  id: string;
  userId: string;
  token: string;
  expiresAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface AuthSessionResult {
  user: AuthUser;
  session: AuthSession;
}

export interface AuthProfileUpdate {
  name?: string;
  image?: string | null;
  timezone?: string;
}

export interface AuthPort {
  getSession: (headers: Headers) => Promise<AuthSessionResult | null>;
  updateProfile: (headers: Headers, input: AuthProfileUpdate) => Promise<AuthUser>;
  handler: (req: Request) => Promise<Response>;
}

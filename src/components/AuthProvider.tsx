import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { supabase } from "../lib/supabase";
import { recordSecurityEvent } from "../lib/securityEvents";
import type { User, Session } from "@supabase/supabase-js";
import type { AppRoleKey } from "../lib/roleNavigation";

interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: AppRoleKey;
  preferences: Record<string, unknown>;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let revision = 0;
    let profileTimer: ReturnType<typeof setTimeout>;
    let signInAuditTimer: ReturnType<typeof setTimeout>;
    let activeUserId: string | undefined;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      const current = ++revision;
      clearTimeout(profileTimer);
      const userId = nextSession?.user.id;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (activeUserId !== userId) {
        clearTimeout(signInAuditTimer);
        setProfile(null);
        setLoading(Boolean(userId));
      }
      activeUserId = userId;
      if (!userId) {
        setLoading(false);
        return;
      }
      if (event === "SIGNED_IN") {
        clearTimeout(signInAuditTimer);
        signInAuditTimer = setTimeout(() => {
          void recordSecurityEvent("sign_in", "Signed in");
        }, 0);
      }
      // Auth listeners run under the session lock. Read the profile after it is released.
      profileTimer = setTimeout(async () => {
        try {
          const { data, error } = await supabase.from("user_profiles").select("*").eq("id", userId).maybeSingle();
          if (current !== revision) return;
          if (error) throw error;
          setProfile(data);
        } catch (error) {
          if (current === revision) console.error("Auth profile error:", error);
        } finally {
          if (current === revision) setLoading(false);
        }
      }, 0);
    });
    return () => {
      ++revision;
      clearTimeout(profileTimer);
      clearTimeout(signInAuditTimer);
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError) throw signInError;
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
      },
    });

    if (error) throw error;
  };

  const signOut = async () => {
    await recordSecurityEvent("sign_out", "Signed out");
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  return (
    <AuthContext.Provider
      value={{ user, profile, session, loading, signIn, signUp, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

/** Safe on public/demo surfaces that may render outside AuthProvider. */
export function useOptionalAuth() {
  return useContext(AuthContext);
}

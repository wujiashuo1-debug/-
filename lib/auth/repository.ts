import "server-only";
import type { User } from "@/types/auth";
import { database } from "./sqlite";
export interface AuthRepository {
  findByEmail(email: string): User | undefined;
  create(
    user: User,
    passwordHash: string,
    session: { hash: string; expires: number },
  ): void;
}
export const authRepository: AuthRepository = {
  findByEmail(email) {
    return database()
      .prepare("SELECT * FROM users WHERE email=?")
      .get(email) as unknown as User | undefined;
  },
  create(user, passwordHash, session) {
    const db = database();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT INTO users VALUES(?,?,?,?,?,?)").run(
        user.id,
        user.name,
        user.email,
        user.role,
        user.createdAt,
        user.updatedAt,
      );
      db.prepare("INSERT INTO credentials VALUES(?,?)").run(
        user.id,
        passwordHash,
      );
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
        session.hash,
        user.id,
        session.expires,
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  },
};

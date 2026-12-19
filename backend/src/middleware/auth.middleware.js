import { verifyToken } from "../utils/jwt.js";
import { prisma } from "../db/client.js";

export const createAuthMiddleware = (db = prisma) => async (req, res, next) => {
  const authHeader = req.headers["authorization"];

  if (!authHeader) {
    return res.status(401).json({ error: "No token provided" });
  }

  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Invalid authorization format" });
  }

  const token = authHeader.split(" ")[1];
  const decoded = verifyToken(token);

  if (!decoded || !decoded.id) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }

  try {
    if (decoded.sessionId && db.session) {
      const session = await db.session.findUnique({
        where: { id: decoded.sessionId },
        select: { id: true, userId: true, revokedAt: true, expiresAt: true },
      });
      if (!session || session.userId !== decoded.id || session.revokedAt || session.expiresAt < new Date()) {
        return res.status(401).json({ error: "Session revoked or expired" });
      }
    }

    const liveUser = await db.user.findUnique({
      where: { id: decoded.id },
      select: { id: true, email: true, role: true, organizationId: true },
    });

    if (!liveUser) {
      return res.status(401).json({ error: "User account no longer active" });
    }

    req.user = {
      id: liveUser.id,
      email: liveUser.email,
      role: liveUser.role,
      organizationId: liveUser.organizationId,
      sessionId: decoded.sessionId ?? null,
    };

    return next();
  } catch (error) {
    return next(error);
  }
};

export const authMiddleware = createAuthMiddleware();

import type { Request, Response } from "express";
import * as authService from "./auth.service.js";

export async function register(req: Request, res: Response): Promise<void> {
  const result = await authService.registerUser(req.body);
  res.status(201).json(result);
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await authService.loginUser(req.body);
  res.status(200).json(result);
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const result = await authService.rotateRefreshToken(req.body.refreshToken);
  res.status(200).json(result);
}

export async function logout(req: Request, res: Response): Promise<void> {
  await authService.logoutRefreshToken(req.body.refreshToken, req.user!.id);
  res.status(200).json({ message: "Logged out." });
}

export async function logoutAll(req: Request, res: Response): Promise<void> {
  const revokedCount = await authService.logoutAllSessions(req.user!.id);
  res.status(200).json({ message: "Logged out from all sessions.", revokedCount });
}

export async function me(req: Request, res: Response): Promise<void> {
  const profile = await authService.getUserProfile(req.user!.id);
  res.status(200).json({ user: profile });
}

export async function updateProfile(req: Request, res: Response): Promise<void> {
  const profile = await authService.updateUserProfile(req.user!.id, req.body);
  res.status(200).json({ user: profile });
}

export async function updatePreferences(req: Request, res: Response): Promise<void> {
  const profile = await authService.updateUserPreferences(req.user!.id, req.body);
  res.status(200).json({ user: profile });
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const result = await authService.changeUserPassword(req.user!.id, req.body);
  res.status(200).json({
    message: "Password updated and previous sessions revoked.",
    ...result,
  });
}

export async function deleteAccount(req: Request, res: Response): Promise<void> {
  await authService.deleteUserAccount(req.user!.id, req.body.password);
  res.status(200).json({ message: "Account deleted." });
}

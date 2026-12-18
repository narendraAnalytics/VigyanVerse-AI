'use client';

// The staff door (owner 2026-12-17): on the Home page the header logo opens the teacher sign-in as a pop-up
// (components/teacher/StaffDoor.tsx, mounted once in BookShell). On every other page the logo still goes Home.
import { createStore } from './store';

export const staffDoor = createStore({ open: false });

export const openStaffDoor = () => staffDoor.set({ open: true });
export const closeStaffDoor = () => staffDoor.set({ open: false });

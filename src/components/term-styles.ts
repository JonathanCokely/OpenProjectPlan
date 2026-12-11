import {
  Baby,
  Bike,
  BookOpen,
  Bus,
  Construction,
  Droplets,
  HeartHandshake,
  Home,
  Landmark,
  Leaf,
  Lightbulb,
  Palette,
  School,
  Shapes,
  Store,
  Sun,
  Trees,
  Users,
  Utensils,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import type { CategoryIconName, StageTone } from "@/lib/constants";

// Shared by the badges (server) and the list editors (browser).

// Stages borrow street-sign meanings: white for an idea, blue for information
// and planning, school-zone yellow when help is needed, work-zone orange while
// work is underway, green once it's done. Custom stages pick one of these tones.
export const STAGE_TONE_STYLES: Record<StageTone, string> = {
  neutral: "border-control bg-card text-ink",
  info: "border-info bg-info text-white",
  support: "border-support-hover bg-support text-ink",
  work: "border-work bg-work text-ink",
  done: "border-primary bg-primary text-white",
  muted: "border-line-strong bg-muted text-muted-foreground",
};

export const CATEGORY_ICONS: Record<CategoryIconName, LucideIcon> = {
  trees: Trees,
  construction: Construction,
  store: Store,
  home: Home,
  palette: Palette,
  utensils: Utensils,
  bus: Bus,
  leaf: Leaf,
  shapes: Shapes,
  heart: HeartHandshake,
  school: School,
  bike: Bike,
  droplets: Droplets,
  sun: Sun,
  users: Users,
  landmark: Landmark,
  wifi: Wifi,
  baby: Baby,
  book: BookOpen,
  lightbulb: Lightbulb,
};

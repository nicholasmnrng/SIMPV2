// Dijalankan Next.js sebelum hidrasi, sebelum router mendengarkan riwayat.
import { installHistoryGuard } from "@/features/pwa/history-guard";

installHistoryGuard();

import { useCallback, useEffect, useState } from 'react';
import { History, MessageSquare, Sparkles } from 'lucide-react';
import { getAiInsights, getChatHistory } from '../services/dashboardService';
import { type ExtendedErrorCode } from '../lib/errors';
import type { AiInsightRecord, ChatLog } from '../features/dashboard/dashboardTypes';
import { formatWibDateTime } from '../features/dashboard/dashboardTypes';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { TableSkeleton } from './ui/Skeleton';
import { ErrorState } from './ui/ErrorState';

interface AiHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateInsight: () => void;
}

type HistoryTab = 'insight' | 'chat';

export function AiHistoryModal({ isOpen, onClose, onCreateInsight }: AiHistoryModalProps) {
  const [tab, setTab] = useState<HistoryTab>('insight');
  const [insights, setInsights] = useState<AiInsightRecord[]>([]);
  const [chats, setChats] = useState<ChatLog[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorCode, setErrorCode] = useState<ExtendedErrorCode | ''>('');

  const loadHistory = useCallback(async () => {
    setIsLoading(true);
    setErrorCode('');
    try {
      const [insightRows, chatRows] = await Promise.all([getAiInsights(), getChatHistory()]);
      setInsights(insightRows);
      setChats(chatRows);
    } catch {
      setErrorCode('NETWORK_ERROR');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void loadHistory();
  }, [isOpen, loadHistory]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Riwayat AI" maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('insight')}
            aria-pressed={tab === 'insight'}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700 ${
              tab === 'insight'
                ? 'border-forest-900 bg-forest-900 text-canvas-50'
                : 'border-soga-600/50 bg-canvas-50 text-forest-900 hover:bg-canvas-100'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Ringkasan AI
          </button>
          <button
            type="button"
            onClick={() => setTab('chat')}
            aria-pressed={tab === 'chat'}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soga-700 ${
              tab === 'chat'
                ? 'border-forest-900 bg-forest-900 text-canvas-50'
                : 'border-soga-600/50 bg-canvas-50 text-forest-900 hover:bg-canvas-100'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Chat Asisten
          </button>
        </div>

        {isLoading ? (
          <TableSkeleton rows={3} />
        ) : errorCode ? (
          <ErrorState code={errorCode || 'INTERNAL_ERROR'} compact onRetry={loadHistory} />
        ) : (
          <div className="space-y-2.5">
            {tab === 'insight' && insights.length === 0 ? (
              <div className="rounded-xl border border-canvas-200 bg-canvas-50 p-6 text-center">
                <History className="mx-auto h-8 w-8 text-soga-700" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-forest-900">Belum ada ringkasan AI</p>
                <p className="mt-1 text-xs text-forest-800/80">
                  Buat ringkasan mingguan untuk melihat analisis otomatis di sini.
                </p>
                <Button variant="primary" size="sm" className="mt-3" onClick={onCreateInsight}>
                  Buat Ringkasan
                </Button>
              </div>
            ) : null}

            {tab === 'insight' && insights.length > 0
              ? insights.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-canvas-200 bg-canvas-50 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-forest-900">{item.periode}</p>
                      <Badge variant={item.is_fallback ? 'warning' : 'sage'}>
                        {item.is_fallback ? 'Ringkasan otomatis' : 'AI'}
                      </Badge>
                    </div>
                    <p className="mt-1.5 line-clamp-3 text-xs text-forest-800">
                      {item.isi_json?.ringkasan || '-'}
                    </p>
                    <p className="mt-1 text-[11px] text-forest-800/65">
                      {item.created_at ? formatWibDateTime(item.created_at) : '-'}
                    </p>
                  </div>
                ))
              : null}

            {tab === 'chat' && chats.length === 0 ? (
              <div className="rounded-xl border border-canvas-200 bg-canvas-50 p-6 text-center">
                <History className="mx-auto h-8 w-8 text-soga-700" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-forest-900">Belum ada percakapan</p>
                <p className="mt-1 text-xs text-forest-800/80">
                  Ajukan pertanyaan ke Asisten Keuangan untuk memulai riwayat.
                </p>
              </div>
            ) : null}

            {tab === 'chat' && chats.length > 0
              ? chats.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-canvas-200 bg-canvas-50 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-forest-900">
                        {item.pertanyaan || '(tanpa pertanyaan)'}
                      </p>
                      <Badge variant={item.ditolak_luar_konteks ? 'warning' : 'sage'}>
                        {item.ditolak_luar_konteks ? 'Di luar konteks' : 'Terjawab'}
                      </Badge>
                    </div>
                    <p className="mt-1.5 line-clamp-3 text-xs text-forest-800">
                      {item.jawaban || '-'}
                    </p>
                    <p className="mt-1 text-[11px] text-forest-800/65">
                      {item.intent_terdeteksi || '-'} • {formatWibDateTime(item.created_at)}
                    </p>
                  </div>
                ))
              : null}
          </div>

        )}

        <div className="flex justify-end border-t border-canvas-200 pt-3">
          <Button variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}

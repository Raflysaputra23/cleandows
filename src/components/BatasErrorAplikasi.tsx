import { Component, type ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface PropsBatasErrorAplikasi {
  children: ReactNode;
}

interface StateBatasErrorAplikasi {
  pesanError: string | null;
}

export class BatasErrorAplikasi extends Component<
  PropsBatasErrorAplikasi,
  StateBatasErrorAplikasi
> {
  state: StateBatasErrorAplikasi = {
    pesanError: null,
  };

  static getDerivedStateFromError(error: Error): StateBatasErrorAplikasi {
    return {
      pesanError: error.message || 'Terjadi kesalahan antarmuka yang tidak terduga.',
    };
  }

  private tanganiMuatUlang = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.pesanError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-latar p-6 text-utama">
        <div className="w-full max-w-md rounded-2xl border border-garis bg-permukaan p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-aksen-merah/15 text-aksen-merah">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="font-judul text-base font-bold text-utama">
                Gagal Memuat Antarmuka Cleandows
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-sekunder">
                Terjadi gangguan saat merender tampilan aplikasi. Silakan muat ulang jendela ini.
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-garis bg-latar/70 p-3 font-mono text-[11px] break-words text-aksen-merah">
            {this.state.pesanError}
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={this.tanganiMuatUlang}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-aksen-biru px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      </div>
    );
  }
}

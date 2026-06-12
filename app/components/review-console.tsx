"use client";

import { FormEvent, useCallback, useMemo, useState } from "react";
import {
  Check,
  ClipboardCheck,
  Edit2,
  Link2,
  Loader2,
  Plug,
  Plus,
  RefreshCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2
} from "lucide-react";
import type { DraftMode, DraftRecord, KnownProductRecord, ProductRecord, SignalRecord } from "@/lib/types";
import type { ProductAnalytics } from "@/lib/services/analytics";

type ApiEnvelope<T> = { data: T } | { error: { message: string } };

type ProductForm = {
  name: string;
  url: string;
  what_it_does: string;
  pain_it_solves: string;
  who_has_pain: string;
  never_sound_like: string;
};

type KnownProductForm = {
  name: string;
  url: string;
  what_it_solves: string;
  audience: string;
  relationship_disclosure: string;
};

type SignalForm = {
  signal_type: "founder_distribution_pain" | "user_solution_pain";
  matched_known_product_id: string;
  platform: "reddit" | "hacker_news";
  post_url: string;
  post_id: string;
  post_content: string;
  author_handle: string;
  community: string;
  connector_reason: string;
};

const emptyProductForm: ProductForm = {
  name: "",
  url: "",
  what_it_does: "",
  pain_it_solves: "",
  who_has_pain: "",
  never_sound_like: ""
};

const emptyKnownProductForm: KnownProductForm = {
  name: "",
  url: "",
  what_it_solves: "",
  audience: "",
  relationship_disclosure: "not affiliated, just seems relevant"
};

const emptySignalForm: SignalForm = {
  signal_type: "founder_distribution_pain",
  matched_known_product_id: "",
  platform: "reddit",
  post_url: "",
  post_id: "",
  post_content: "",
  author_handle: "",
  community: "r/startups",
  connector_reason: ""
};

async function parseApi<T>(response: Response): Promise<T> {
  const envelope = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || "error" in envelope) {
    throw new Error("error" in envelope ? envelope.error.message : "Request failed");
  }

  return envelope.data;
}

export function ReviewConsole() {
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [knownProducts, setKnownProducts] = useState<KnownProductRecord[]>([]);
  const [signals, setSignals] = useState<SignalRecord[]>([]);
  const [drafts, setDrafts] = useState<DraftRecord[]>([]);
  const [analytics, setAnalytics] = useState<ProductAnalytics | null>(null);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [queue, setQueue] = useState<"founder_distribution_pain" | "user_solution_pain">(
    "founder_distribution_pain"
  );
  const [productForm, setProductForm] = useState<ProductForm>(emptyProductForm);
  const [knownProductForm, setKnownProductForm] = useState<KnownProductForm>(emptyKnownProductForm);
  const [signalForm, setSignalForm] = useState<SignalForm>(emptySignalForm);

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === selectedProductId) ?? products[0],
    [products, selectedProductId]
  );

  const api = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      if (!token) {
        throw new Error("Enter an owner token or Supabase access token");
      }

      const response = await fetch(path, {
        ...init,
        headers: {
          authorization: `Bearer ${token}`,
          ...(init.body ? { "content-type": "application/json" } : {}),
          ...init.headers
        }
      });

      return parseApi<T>(response);
    },
    [token]
  );

  const refresh = useCallback(async () => {
    if (!token) {
      return;
    }

    setLoading(true);
    setStatus("Refreshing");
    try {
      const nextProducts = await api<ProductRecord[]>("/api/products");
      const nextKnownProducts = await api<KnownProductRecord[]>("/api/known-products");
      const activeProductId = selectedProductId || nextProducts[0]?.id || "";
      const query = activeProductId ? `?productId=${activeProductId}` : "";
      const [nextSignals, nextDrafts, nextAnalytics] = await Promise.all([
        api<SignalRecord[]>(`/api/signals${query}`),
        api<DraftRecord[]>(`/api/drafts${query}`),
        activeProductId
          ? api<ProductAnalytics>(`/api/analytics/${activeProductId}`)
          : Promise.resolve(null)
      ]);

      setProducts(nextProducts);
      setKnownProducts(nextKnownProducts);
      setSelectedProductId(activeProductId);
      setSignals(nextSignals);
      setDrafts(nextDrafts);
      setAnalytics(nextAnalytics);
      setStatus("Ready");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Refresh failed");
    } finally {
      setLoading(false);
    }
  }, [api, selectedProductId, token]);

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    try {
      const product = await api<ProductRecord>("/api/products", {
        method: "POST",
        body: JSON.stringify(productForm)
      });
      setProductForm(emptyProductForm);
      setSelectedProductId(product.id);
      setStatus("Product saved");
      await refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Product save failed");
    } finally {
      setLoading(false);
    }
  }

  async function submitKnownProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    try {
      await api<KnownProductRecord>("/api/known-products", {
        method: "POST",
        body: JSON.stringify(knownProductForm)
      });
      setKnownProductForm(emptyKnownProductForm);
      setStatus("Known product saved");
      await refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Known product save failed");
    } finally {
      setLoading(false);
    }
  }

  async function submitSignal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProduct) {
      setStatus("Create a product first");
      return;
    }

    setLoading(true);
    try {
      await api<SignalRecord>("/api/signals", {
        method: "POST",
        body: JSON.stringify({
          ...signalForm,
          product_id: selectedProduct.id,
          matched_known_product_id: signalForm.matched_known_product_id || undefined,
          connector_reason: signalForm.connector_reason || undefined,
          author_handle: signalForm.author_handle || undefined,
          community: signalForm.community || undefined
        })
      });
      setSignalForm({ ...emptySignalForm, signal_type: signalForm.signal_type });
      setQueue(signalForm.signal_type);
      setStatus("Signal queued");
      await refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Signal queue failed");
    } finally {
      setLoading(false);
    }
  }

  async function generateDraft(signal: SignalRecord) {
    setLoading(true);
    try {
      const draftMode: DraftMode =
        signal.signal_type === "founder_distribution_pain"
          ? "founder_distribution_help"
          : signal.matched_known_product_id
            ? "user_direct_recommendation"
            : "user_connector_question";
      await api<DraftRecord>("/api/drafts", {
        method: "POST",
        body: JSON.stringify({ signal_id: signal.id, draft_mode: draftMode })
      });
      setStatus("Draft created");
      await refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Draft failed");
    } finally {
      setLoading(false);
    }
  }

  async function rejectDraft(draft: DraftRecord) {
    const reason = window.prompt("Rejection reason");
    if (!reason) {
      return;
    }

    await api<DraftRecord>(`/api/drafts/${draft.id}/reject`, {
      method: "PUT",
      body: JSON.stringify({ rejection_reason: reason })
    });
    setStatus("Draft rejected");
    await refresh();
  }

  async function editDraftText(draft: DraftRecord) {
    const draftText = window.prompt("Edit draft", draft.draft_text);
    if (!draftText || draftText === draft.draft_text) {
      return;
    }

    await api<DraftRecord>(`/api/drafts/${draft.id}/edit-post`, {
      method: "PUT",
      body: JSON.stringify({ draft_text: draftText })
    });
    setStatus("Draft edited");
    await refresh();
  }

  async function markPosted(draft: DraftRecord) {
    await api<DraftRecord>(`/api/drafts/${draft.id}/mark-posted`, {
      method: "PUT",
      body: JSON.stringify({ posted_url: "" })
    });
    setStatus("Marked posted");
    await refresh();
  }

  async function postNow(draft: DraftRecord) {
    const confirmed = window.confirm("Post this reply from the connected Reddit account?");
    if (!confirmed) {
      return;
    }

    await api<{ draft: DraftRecord; platformPostId: string | null }>(`/api/drafts/${draft.id}/post`, {
      method: "PUT",
      body: JSON.stringify({ confirm: true })
    });
    setStatus("Posted");
    await refresh();
  }

  async function connectReddit() {
    const result = await api<{ authorizationUrl: string }>("/api/connect/reddit", {
      method: "POST"
    });
    window.location.href = result.authorizationUrl;
  }

  const visibleSignals = signals.filter((signal) => signal.signal_type === queue);
  const draftsBySignal = new Map(drafts.map((draft) => [draft.signal_id, draft]));

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <div>
            <h1>Seeker</h1>
            <p>Pooja&apos;s connector console</p>
          </div>
        </div>

        <div className="panel side-panel">
          <div className="field">
            <label htmlFor="token">Access token</label>
            <input
              id="token"
              className="input"
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Bearer token"
            />
          </div>
          <div className="toolbar">
            <button className="button secondary" type="button" onClick={refresh} disabled={!token || loading}>
              {loading ? <Loader2 size={16} /> : <RefreshCcw size={16} />}
              Sync
            </button>
            <button className="button secondary icon" type="button" onClick={connectReddit} disabled={!token}>
              <Plug size={16} />
            </button>
          </div>
          <div className="status">
            <ShieldCheck size={15} />
            <span>&nbsp;{status || "Locked"}</span>
          </div>
        </div>

        <form className="panel side-panel" onSubmit={submitProduct}>
          <div className="section-header">
            <h3>Product Brain</h3>
            <button className="button icon" type="submit" disabled={!token || loading}>
              <Plus size={16} />
            </button>
          </div>
          <Input label="Name" value={productForm.name} onChange={(name) => setProductForm({ ...productForm, name })} />
          <Input label="URL" value={productForm.url} onChange={(url) => setProductForm({ ...productForm, url })} />
          <Textarea
            label="What it does"
            value={productForm.what_it_does}
            onChange={(what_it_does) => setProductForm({ ...productForm, what_it_does })}
          />
          <Textarea
            label="Pain solved"
            value={productForm.pain_it_solves}
            onChange={(pain_it_solves) => setProductForm({ ...productForm, pain_it_solves })}
          />
          <Textarea
            label="Who has pain"
            value={productForm.who_has_pain}
            onChange={(who_has_pain) => setProductForm({ ...productForm, who_has_pain })}
          />
          <Textarea
            label="Never sound like"
            value={productForm.never_sound_like}
            onChange={(never_sound_like) => setProductForm({ ...productForm, never_sound_like })}
          />
        </form>
      </aside>

      <section className="main">
        <div className="topbar">
          <div>
            <h2>Review Queue</h2>
            <p className="small">
              {selectedProduct ? selectedProduct.name : "No product selected"}
            </p>
          </div>
          <div className="toolbar">
            <select
              className="select"
              value={selectedProduct?.id ?? ""}
              onChange={(event) => setSelectedProductId(event.target.value)}
            >
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="metric-row">
          <Metric label="Signals" value={analytics?.signals_found ?? 0} />
          <Metric label="Founder pain" value={analytics?.founder_distribution_signals ?? 0} />
          <Metric label="User pain" value={analytics?.user_solution_signals ?? 0} />
          <Metric label="Posted" value={analytics?.replies_posted ?? 0} />
        </div>

        <div className="grid">
          <form className="panel section span-4" onSubmit={submitKnownProduct}>
            <div className="section-header">
              <h3>Known Products</h3>
              <button className="button icon" type="submit" disabled={!token || loading}>
                <Plus size={16} />
              </button>
            </div>
            <Input
              label="Name"
              value={knownProductForm.name}
              onChange={(name) => setKnownProductForm({ ...knownProductForm, name })}
            />
            <Input
              label="URL"
              value={knownProductForm.url}
              onChange={(url) => setKnownProductForm({ ...knownProductForm, url })}
            />
            <Textarea
              label="Solves"
              value={knownProductForm.what_it_solves}
              onChange={(what_it_solves) => setKnownProductForm({ ...knownProductForm, what_it_solves })}
            />
            <Input
              label="Disclosure"
              value={knownProductForm.relationship_disclosure}
              onChange={(relationship_disclosure) =>
                setKnownProductForm({ ...knownProductForm, relationship_disclosure })
              }
            />
          </form>

          <form className="panel section span-8" onSubmit={submitSignal}>
            <div className="section-header">
              <h3>Scout Ingest</h3>
              <button className="button" type="submit" disabled={!selectedProduct || !token || loading}>
                <Plus size={16} />
                Queue
              </button>
            </div>
            <div className="grid">
              <div className="span-4 field">
                <label htmlFor="signal-type">Queue</label>
                <select
                  id="signal-type"
                  className="select"
                  value={signalForm.signal_type}
                  onChange={(event) =>
                    setSignalForm({
                      ...signalForm,
                      signal_type: event.target.value as SignalForm["signal_type"]
                    })
                  }
                >
                  <option value="founder_distribution_pain">Founder distribution</option>
                  <option value="user_solution_pain">User solution</option>
                </select>
              </div>
              <div className="span-4 field">
                <label htmlFor="platform">Platform</label>
                <select
                  id="platform"
                  className="select"
                  value={signalForm.platform}
                  onChange={(event) =>
                    setSignalForm({ ...signalForm, platform: event.target.value as SignalForm["platform"] })
                  }
                >
                  <option value="reddit">Reddit</option>
                  <option value="hacker_news">Hacker News</option>
                </select>
              </div>
              <div className="span-4 field">
                <label htmlFor="known-product">Match</label>
                <select
                  id="known-product"
                  className="select"
                  value={signalForm.matched_known_product_id}
                  onChange={(event) =>
                    setSignalForm({ ...signalForm, matched_known_product_id: event.target.value })
                  }
                >
                  <option value="">None</option>
                  {knownProducts.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="span-6">
                <Input
                  label="Post URL"
                  value={signalForm.post_url}
                  onChange={(post_url) => setSignalForm({ ...signalForm, post_url })}
                />
              </div>
              <div className="span-6">
                <Input
                  label="Post ID"
                  value={signalForm.post_id}
                  onChange={(post_id) => setSignalForm({ ...signalForm, post_id })}
                />
              </div>
              <div className="span-6">
                <Input
                  label="Community"
                  value={signalForm.community}
                  onChange={(community) => setSignalForm({ ...signalForm, community })}
                />
              </div>
              <div className="span-6">
                <Input
                  label="Author"
                  value={signalForm.author_handle}
                  onChange={(author_handle) => setSignalForm({ ...signalForm, author_handle })}
                />
              </div>
              <div className="span-12">
                <Textarea
                  label="Post"
                  value={signalForm.post_content}
                  onChange={(post_content) => setSignalForm({ ...signalForm, post_content })}
                />
              </div>
              <div className="span-12">
                <Input
                  label="Connector reason"
                  value={signalForm.connector_reason}
                  onChange={(connector_reason) => setSignalForm({ ...signalForm, connector_reason })}
                />
              </div>
            </div>
          </form>

          <div className="panel section span-12">
            <div className="section-header">
              <h3>Signals</h3>
              <div className="tabs">
                <button
                  type="button"
                  className={`tab ${queue === "founder_distribution_pain" ? "active" : ""}`}
                  onClick={() => setQueue("founder_distribution_pain")}
                >
                  Founders
                </button>
                <button
                  type="button"
                  className={`tab ${queue === "user_solution_pain" ? "active" : ""}`}
                  onClick={() => setQueue("user_solution_pain")}
                >
                  Users
                </button>
              </div>
            </div>
            <div className="queue">
              {visibleSignals.map((signal) => {
                const draft = draftsBySignal.get(signal.id);
                return (
                  <article className="item" key={signal.id}>
                    <div className="item-head">
                      <div>
                        <h4 className="item-title">{signal.community ?? signal.platform}</h4>
                        <p className="copy">{signal.post_content.slice(0, 260)}</p>
                      </div>
                      <div className="toolbar">
                        <a className="button secondary icon" href={signal.post_url} target="_blank" rel="noreferrer">
                          <Link2 size={16} />
                        </a>
                        <button className="button" type="button" onClick={() => generateDraft(signal)} disabled={loading}>
                          <Sparkles size={16} />
                          Draft
                        </button>
                      </div>
                    </div>
                    <div className="tags">
                      <span className="tag good">{Math.round(signal.intent_score * 100)}%</span>
                      <span className="tag">{signal.urgency}</span>
                      {signal.pain_tags.map((tag) => (
                        <span className="tag" key={tag}>
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="copy">{signal.why}</p>
                    {draft ? (
                      <DraftPanel
                        draft={draft}
                        onEdit={editDraftText}
                        onReject={rejectDraft}
                        onMarkPosted={markPosted}
                        onPostNow={postNow}
                      />
                    ) : null}
                  </article>
                );
              })}
              {visibleSignals.length === 0 ? <p className="copy">No signals in this queue.</p> : null}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function Input(props: { label: string; value: string; onChange: (value: string) => void }) {
  const id = props.label.toLowerCase().replace(/\s+/g, "-");
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <input
        id={id}
        className="input"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </div>
  );
}

function Textarea(props: { label: string; value: string; onChange: (value: string) => void }) {
  const id = props.label.toLowerCase().replace(/\s+/g, "-");
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <textarea
        id={id}
        className="textarea"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </div>
  );
}

function Metric(props: { label: string; value: number }) {
  return (
    <div className="metric">
      <strong>{Number.isInteger(props.value) ? props.value : `${Math.round(props.value * 100)}%`}</strong>
      <span>{props.label}</span>
    </div>
  );
}

function DraftPanel(props: {
  draft: DraftRecord;
  onEdit: (draft: DraftRecord) => void;
  onReject: (draft: DraftRecord) => void;
  onMarkPosted: (draft: DraftRecord) => void;
  onPostNow: (draft: DraftRecord) => void;
}) {
  const policyState = props.draft.policy_violations.length === 0 ? "good" : "bad";
  return (
    <div className="item">
      <div className="item-head">
        <div>
          <h4 className="item-title">{props.draft.draft_mode.replaceAll("_", " ")}</h4>
          <p className="copy">{props.draft.draft_text}</p>
        </div>
        <div className="toolbar">
          <button className="button secondary icon" type="button" onClick={() => props.onEdit(props.draft)}>
            <Edit2 size={16} />
          </button>
          <button className="button secondary icon" type="button" onClick={() => props.onMarkPosted(props.draft)}>
            <ClipboardCheck size={16} />
          </button>
          <button className="button danger icon" type="button" onClick={() => props.onReject(props.draft)}>
            <Trash2 size={16} />
          </button>
          <button
            className="button icon"
            type="button"
            onClick={() => props.onPostNow(props.draft)}
            disabled={props.draft.policy_violations.length > 0}
          >
            <Send size={16} />
          </button>
        </div>
      </div>
      <div className="tags">
        <span className={`tag ${policyState}`}>
          {props.draft.policy_violations.length === 0 ? <Check size={14} /> : null}
          {props.draft.policy_violations.length === 0 ? "policy clear" : "policy blocked"}
        </span>
        {props.draft.requires_manual_product_approval ? <span className="tag warn">manual product approval</span> : null}
        {props.draft.policy_violations.map((violation) => (
          <span className="tag bad" key={violation}>
            {violation}
          </span>
        ))}
      </div>
    </div>
  );
}

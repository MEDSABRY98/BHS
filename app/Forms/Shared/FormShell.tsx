'use client';

// One page frame for every form: login, permissions, the sidebar (New / Archive),
// the header (title + the form's own icons + Save) and the archive list.
// The form itself is given by renderNew(ctx) and only fills ctx.registerSave.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutGrid, Loader2, Menu, Save, X, type LucideIcon } from 'lucide-react';
import Login from '@/app/Components/Auth/Login';
import MainLoader from '@/app/Components/Loading/MainLoader';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { toast } from '@/app/Components/Notification';
import { restoreSessionUser } from '@/app/Components/Auth/SessionClient';
import { useSyncLiveUser } from '@/app/Components/Auth/AppSessionProvider';
import { useModuleTabAudit } from '@/app/Admin/Audit/UseModuleTabAudit';
import ModuleSidebar from '@/app/Components/Layout/ModuleSidebar';
import { SidebarActionButton } from '@/app/Components/Layout/SidebarFooter';
import FormArchiveList from './FormArchiveList';
import { useModuleRights } from '@/app/Components/Auth/UseModuleRights';
import { formSystemId } from './FormsRegistry';
import { withPreparedBy } from '@/app/Components/Signatures/SignaturePicker';
import { getFormAccess, listFormRecords, saveFormRecord } from './FormsArchiveService';
import type { FormAccess, FormEditorContext, FormRecord, FormSavePayload, FormTabId } from './FormsArchiveTypes';
import NoPermission from '@/app/Components/DataState/NoPermission';

/** one width for every tab (New / Archive / Analysis) of every form, so the page does not jump when the tab changes */
const FORM_PAGE_WIDTH = 'max-w-[1280px]';

interface FormShellProps<T> {
  formId: string;
  title: string;
  icon: LucideIcon;
  renderNew: (ctx: FormEditorContext<T>) => React.ReactNode;
  /** download / print a saved form from the archive */
  onDownload?: (r: FormRecord<T>) => Promise<void>;
  downloadLabel?: string;
  /** download the saved form's lines as an Excel file (archive) */
  onDownloadExcel?: (r: FormRecord<T>) => Promise<void>;
  maxWidth?: string;
  /** show the Title column in the archive (default true) */
  archiveShowTitle?: boolean;
  /** the header Save button text (e.g. "Save & PDF" when saving also downloads the file) */
  saveLabel?: string;
  /** forms that only produce a file (no archive record): no Save button */
  hideSave?: boolean;
  /** forms without an archive: no Archive tab, nothing is saved */
  noArchive?: boolean;
  /** archive: group the rows (e.g. by month) */
  archiveGroupBy?: (r: FormRecord<T>) => { key: string; label: string; noun?: string; hideSum?: boolean; asc?: boolean } | null;
  /** archive: extra buttons in each row's Actions */
  archiveRowActions?: (r: FormRecord<T>) => React.ReactNode;
  /** archive: a total row under the Amount column */
  archiveShowTotal?: boolean;
  /** archive: tick rows; these buttons then appear next to the page title */
  archiveSelectionActions?: (selected: FormRecord<T>[]) => React.ReactNode;
  /** an Analysis tab after the Archive (same saved forms as the archive: own ones, the admin sees all) */
  renderAnalysis?: (records: FormRecord<T>[]) => React.ReactNode;
  /** inside another module's page (a tab there): no login / sidebar of its own, New · Archive · Analysis as a bar on top */
  embedded?: boolean;
  /** embedded: the tab to show, chosen by the host (its sidebar) */
  embeddedTab?: FormTabId;
  /** embedded: the form moved to another tab itself (e.g. Edit from the archive opens New) */
  onEmbeddedTabChange?: (tab: FormTabId) => void;
}

const NO_ACCESS: FormAccess = { use: false, archive: false, admin: false };

export default function FormShell<T = any>({ formId, title, icon, renderNew, onDownload, downloadLabel, onDownloadExcel, maxWidth = 'max-w-[1280px]', archiveShowTitle = true, saveLabel = 'Save', hideSave = false, noArchive = false, archiveGroupBy, archiveRowActions, archiveShowTotal, archiveSelectionActions, renderAnalysis, embedded = false, embeddedTab, onEmbeddedTabChange }: FormShellProps<T>) {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState(embedded);
  const [isChecking, setIsChecking] = useState(!embedded);
  const [, setCurrentUser] = useState<any>(null);
  useSyncLiveUser(setCurrentUser);

  const [access, setAccess] = useState<FormAccess | null>(null);
  const rights = useModuleRights(formSystemId(formId));
  const [activeTab, setActiveTab] = useState<FormTabId>(embeddedTab || 'new');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  useModuleTabAudit(`${title} · ${activeTab === 'new' ? 'New' : activeTab === 'analysis' ? 'Analysis' : 'Archive'}`);

  const [records, setRecords] = useState<FormRecord<T>[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<FormRecord<T> | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [startEmpty, setStartEmpty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionsEl, setActionsEl] = useState<HTMLDivElement | null>(null);
  const [selectionEl, setSelectionEl] = useState<HTMLDivElement | null>(null);
  const saveFn = useRef<(() => FormSavePayload<T> | null) | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem('formsSidebarCollapsed') === 'false') setIsSidebarCollapsed(false);
    } catch {
      // ignore
    }
  }, []);

  const toggleSidebar = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    try {
      localStorage.setItem('formsSidebarCollapsed', String(next));
    } catch {
      // ignore
    }
  };

  const loadAccess = useCallback(async () => {
    try {
      setAccess(await getFormAccess(formId));
    } catch {
      setAccess(NO_ACCESS);
    }
  }, [formId]);

  useEffect(() => {
    if (embedded) {
      void loadAccess(); // the host page has done the login
      return;
    }
    (async () => {
      try {
        const user = await restoreSessionUser();
        if (user) {
          setCurrentUser(user);
          setIsAuthenticated(true);
          await loadAccess();
        }
      } finally {
        setIsChecking(false);
      }
    })();
  }, [loadAccess, embedded]);

  const visibleTabs: FormTabId[] = access
    ? ([access.use && 'new', access.archive && !noArchive && 'archive', access.archive && !noArchive && renderAnalysis && 'analysis'].filter(Boolean) as FormTabId[])
    : [];
  // Archive and Analysis read the same saved forms
  const usesRecords = activeTab === 'archive' || activeTab === 'analysis';

  const loadRecords = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        setRecords((await listFormRecords(formId)) as FormRecord<T>[]);
        setLoadError(null);
        setLoaded(true);
      } catch (err: any) {
        const message = err?.message || 'Could not load the saved forms';
        setLoadError(message);
        toast.error(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [formId],
  );

  // the saved forms are loaded the first time the Archive / Analysis is opened
  useEffect(() => {
    if (usesRecords && access?.archive && !loaded && !loading) void loadRecords();
  }, [usesRecords, access, loaded, loading, loadRecords]);

  useEffect(() => {
    if (visibleTabs.length && !visibleTabs.includes(activeTab)) setActiveTab(visibleTabs[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleTabs.join(','), activeTab]);

  // embedded: the host's sidebar decides the tab; the form tells the host when it moves itself
  useEffect(() => {
    if (embedded && embeddedTab && embeddedTab !== activeTab) {
      if (editing) {
        setEditing(null);
        setStartEmpty(false);
        setFormKey((k) => k + 1);
      }
      setActiveTab(embeddedTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embeddedTab]);
  useEffect(() => {
    if (embedded && embeddedTab && embeddedTab !== activeTab) onEmbeddedTabChange?.(activeTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const registerSave = useCallback((fn: (() => FormSavePayload<T> | null) | null) => {
    saveFn.current = fn;
  }, []);

  const save = async () => {
    const payload = saveFn.current?.();
    if (!payload) return;
    setSaving(true);
    try {
      const { afterSave, ...record } = payload;
      const saved = (await saveFormRecord(formId, record, editing?.ID)) as FormRecord<T>;
      if (loaded) setRecords((prev) => (editing ? prev.map((x) => (x.ID === saved.ID ? saved : x)) : [saved, ...prev]));
      if (editing) {
        toast.success(`${saved.REF_NO} updated`);
        setEditing(null);
        setActiveTab(access?.archive ? 'archive' : 'new');
      } else {
        toast.success(`Saved as ${saved.REF_NO}`);
      }
      // one button: saved, now the PDF / print
      if (afterSave) {
        try {
          await afterSave(saved);
        } catch (e: any) {
          toast.error(`Saved, but the file could not be made: ${e?.message || 'error'}`);
        }
      }
      // a fresh empty form
      setStartEmpty(true);
      setFormKey((k) => k + 1);
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const handleLogin = async (user: any) => {
    setIsAuthenticated(true);
    setCurrentUser(user);
    localStorage.setItem('currentUser', JSON.stringify(user));
    await loadAccess();
  };

  if (isChecking) return <MainLoader message={`Loading ${title}...`} />;
  if (!isAuthenticated) return <Login onLogin={handleLogin} />;

  const sidebarProps = {
    module: 'forms' as const,
    title,
    icon,
    activeTab,
    onTabChange: (tab: FormTabId) => {
      if (editing) {
        setEditing(null);
        setStartEmpty(false);
        setFormKey((k) => k + 1);
      }
      setActiveTab(tab);
    },
    visibleTabs,
    // refresh on every tab: the permissions again, and the saved forms when they are loaded / being looked at
    showRefresh: true,
    onRefresh: async () => {
      await loadAccess();
      if (access?.archive && !noArchive && (usesRecords || loaded)) await loadRecords(true);
    },
    refreshing,
    // back to the list of all the forms
    footer: (
      <SidebarActionButton onClick={() => router.push('/Forms')} title="All Forms">
        <LayoutGrid className="w-5 h-5" />
      </SidebarActionButton>
    ),
  };

  const heading = activeTab === 'archive' ? `${title} · Archive` : activeTab === 'analysis' ? `${title} · Analysis` : editing ? `${title} · ${editing.REF_NO}` : title;

  const main = (
        <div className={embedded ? `${usesRecords ? 'max-w-[1500px]' : maxWidth} mx-auto w-full flex flex-col space-y-5` : `${FORM_PAGE_WIDTH} mx-auto px-4 sm:px-6 pt-6 pb-12 flex-1 w-full flex flex-col space-y-5`}>
          {!access ? (
            <TabLoader className="!min-h-[70vh] flex-1" />
          ) : visibleTabs.length === 0 ? (
            <NoPermission message="You don't have permission to use this form." />
          ) : usesRecords && access.archive && !loaded && !loadError ? (
            // the saved forms are loading: the loader alone, no title
            <TabLoader className="!min-h-[70vh] flex-1" />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl sm:text-3xl font-normal text-black tracking-tighter">{heading}</h1>
                {activeTab === 'archive' && archiveSelectionActions && <div ref={setSelectionEl} className="flex items-center gap-2" />}
                {activeTab === 'new' && (
                  <div className="flex items-center gap-2 ml-auto">
                    {/* the form puts its own icons here */}
                    <div ref={setActionsEl} className="flex items-center gap-2" />
                    {!hideSave && (
                    <button
                      type="button"
                      onClick={() => void save()}
                      disabled={saving}
                      className="h-10 px-4 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                      title={editing ? `${saveLabel} (the changes)` : `${saveLabel} (to the archive)`}
                    >
                      {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {saveLabel}
                    </button>
                    )}
                    {editing && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(null);
                          setStartEmpty(false);
                          setFormKey((k) => k + 1);
                          setActiveTab('archive');
                        }}
                        className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5"
                      >
                        <X className="w-4 h-4" /> Cancel Edit
                      </button>
                    )}
                  </div>
                )}
              </div>

              {activeTab === 'new' && access.use && (
                <div key={editing ? `edit-${editing.ID}` : `new-${formKey}`}>{renderNew({ editing, actionsEl, registerSave, startEmpty: !editing && startEmpty })}</div>
              )}

              {activeTab === 'archive' && access.archive &&
                (loadError && !loaded ? (
                  <TabFetchError message={loadError} onRetry={() => void loadRecords()} />
                ) : (
                  <FormArchiveList
                    formId={formId}
                    records={records}
                    admin={access.admin}
                    canEdit={rights.canEdit && access.use}
                    canDelete={rights.canDelete}
                    onEdit={(r) => {
                      setEditing(r as FormRecord<T>);
                      setActiveTab('new');
                    }}
                    onDeleted={(id) => setRecords((prev) => prev.filter((x) => x.ID !== id))}
                    // re-download: "Prepared By" on the PDF = whoever saved that form
                    onDownload={onDownload ? (r: FormRecord) => withPreparedBy(r.CREATED_BY_NAME, () => (onDownload as (r: FormRecord) => Promise<void>)(r)) : undefined}
                    downloadLabel={downloadLabel}
                    onDownloadExcel={onDownloadExcel as ((r: FormRecord) => Promise<void>) | undefined}
                    showTitle={archiveShowTitle}
                    groupBy={archiveGroupBy as ((r: FormRecord) => { key: string; label: string; noun?: string; hideSum?: boolean; asc?: boolean } | null) | undefined}
                    renderRowActions={archiveRowActions as ((r: FormRecord) => React.ReactNode) | undefined}
                    showTotal={archiveShowTotal}
                    renderSelectionActions={archiveSelectionActions as ((selected: FormRecord[]) => React.ReactNode) | undefined}
                    selectionEl={selectionEl}
                  />
                ))}

              {activeTab === 'analysis' && access.archive && renderAnalysis &&
                (loadError && !loaded ? <TabFetchError message={loadError} onRetry={() => void loadRecords()} /> : renderAnalysis(records))}
            </>
          )}
        </div>
  );

  // inside another module: the tabs as a bar on top, no frame of its own
  if (embedded) {
    return (
      <div className="flex flex-col gap-5">
        {main}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F8F9FA] text-black">
      <aside className={`hidden lg:flex flex-col ${isSidebarCollapsed ? 'w-20' : 'w-72'} bg-white border-r border-slate-200 text-slate-800 fixed h-screen left-0 top-0 z-50 transition-all duration-300`}>
        <ModuleSidebar {...sidebarProps} isCollapsed={isSidebarCollapsed} onToggleCollapse={toggleSidebar} />
      </aside>

      {isMobileSidebarOpen && <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden" onClick={() => setIsMobileSidebarOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 w-72 bg-white text-slate-800 transition-transform duration-300 transform lg:hidden ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} flex flex-col`}>
        <ModuleSidebar {...sidebarProps} isCollapsed={false} onToggleCollapse={() => {}} onCloseMobile={() => setIsMobileSidebarOpen(false)} />
      </aside>

      <div className={`flex-1 flex flex-col min-w-0 ${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-72'} transition-all duration-300`}>
        <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200 shadow-sm lg:hidden">
          <div className="px-4 py-3 flex items-center">
            <button onClick={() => setIsMobileSidebarOpen(true)} className="p-2.5 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-all">
              <Menu className="w-6 h-6" />
            </button>
            <span className="ml-3 text-lg font-extrabold text-slate-800 tracking-tight">{title}</span>
          </div>
        </header>

        {main}
      </div>
    </div>
  );
}

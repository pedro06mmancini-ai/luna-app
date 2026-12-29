import React, { useEffect, useRef, useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: 'luna-d158d.firebaseapp.com',
  projectId: 'luna-d158d',
  storageBucket: 'luna-d158d.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

const SYSTEM_PROMPT = `Você é a LUNA, uma assistente pessoal em português do Brasil voltada para mulheres.
Seja acolhedora, objetiva, prática e elegante. Ajude com organização, rotina, metas, treinos, estudos e ideias do dia a dia.`;

export default function LunaApp() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, 'users', user.uid, 'messages'),
      orderBy('createdAt', 'asc')
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        setMessages(list);
      },
      (err) => {
        console.error(err);
        setError('Não foi possível carregar o histórico no Firestore.');
      }
    );

    return () => unsub();
  }, [user]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function handleLogin() {
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error(err);
      setError('Falha ao entrar com o Google. Verifique os domínios autorizados no Firebase.');
    }
  }

  async function handleLogout() {
    await signOut(auth);
  }

  async function callGemini(history, promptText) {
    const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('VITE_GEMINI_API_KEY não configurada na Vercel.');
    }

    const contents = [
      ...history.slice(-12).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }],
      })),
      { role: 'user', parts: [{ text: promptText }] },
    ];

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents,
        }),
      }
    );

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data?.error?.message || `Erro na API Gemini (${res.status})`);
    }

    const data = await res.json();
    return (
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
      'Não consegui gerar uma resposta agora.'
    );
  }

  async function handleSend(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || !user || sending) return;

    setError('');
    setInput('');
    setSending(true);

    try {
      const msgRef = collection(db, 'users', user.uid, 'messages');
      await addDoc(msgRef, {
        role: 'user',
        text,
        createdAt: serverTimestamp(),
      });

      const reply = await callGemini(messages, text);

      await addDoc(msgRef, {
        role: 'assistant',
        text: reply,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.error(err);
      setError(err.message || 'Erro ao conversar com a LUNA.');
    } finally {
      setSending(false);
    }
  }

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F7FC] text-violet-900">
        Carregando LUNA...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8F7FC] px-4">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-sm border border-violet-100 text-center">
          <div className="mx-auto mb-4 h-12 w-12 rounded-2xl bg-violet-600 text-white flex items-center justify-center text-xl font-bold">
            L
          </div>
          <h1 className="text-2xl font-bold text-gray-900">LUNA</h1>
          <p className="mt-2 text-sm text-gray-600">
            Sua assistente pessoal para rotina, foco e decisões do dia a dia.
          </p>
          {error && (
            <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
          )}
          <button
            onClick={handleLogin}
            className="mt-6 w-full rounded-2xl bg-violet-600 py-3 px-4 text-sm font-semibold text-white hover:bg-violet-700 transition"
          >
            Entrar com Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7FC]">
      <header className="sticky top-0 z-10 flex items-center justify-between bg-white/90 backdrop-blur border-b border-violet-100 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="h-8 w-8 rounded-xl bg-violet-600 text-white flex items-center justify-center font-bold text-sm">
            L
          </span>
          <div>
            <h1 className="text-sm font-bold text-gray-900 leading-tight">LUNA</h1>
            <p className="text-xs text-gray-500">{user.displayName || user.email}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          Sair
        </button>
      </header>

      <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-6 space-y-4 overflow-y-auto">
        {messages.length === 0 && (
          <div className="rounded-2xl bg-white border border-violet-100 p-6 text-center text-sm text-gray-600">
            Oi! Como posso te ajudar hoje?
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-violet-600 text-white'
                  : 'bg-white text-gray-800 border border-violet-100 shadow-xs'
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-white border border-violet-100 px-4 py-3 text-sm text-gray-500">
              LUNA está pensando...
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </main>

      <form
        onSubmit={handleSend}
        className="sticky bottom-0 bg-white border-t border-violet-100 px-4 py-3"
      >
        <div className="mx-auto flex max-w-3xl gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Digite sua mensagem para a LUNA..."
            className="flex-1 rounded-2xl border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="rounded-2xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            Enviar
          </button>
        </div>
      </form>
    </div>
  );
}

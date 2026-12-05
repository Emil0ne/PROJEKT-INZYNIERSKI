import { motion } from 'framer-motion';
import { MapPinOff, ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="min-h-[80vh] flex flex-col items-center justify-center px-4 text-center">
      <motion.div 
        initial={{ scale: 0, rotate: -15 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.5 }}
        className="w-20 h-20 bg-emerald-50 border border-emerald-200 rounded-full flex items-center justify-center mb-6 shadow-float"
      >
        <MapPinOff className="w-9 h-9 text-emerald-700" />
      </motion.div>
      <h1 className="text-6xl font-extrabold tracking-tight text-zinc-900 mb-3">404</h1>
      <h2 className="text-xl font-semibold tracking-tight text-zinc-800 mb-4">Zgubiłeś się na szlaku?</h2>
      <p className="text-stone-600 max-w-md mb-8 leading-relaxed">
        Wygląda na to, że ta ścieżka prowadzi donikąd. Strona, której szukasz, nie istnieje lub została przeniesiona. 
      </p>
      <Link to="/" className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-full text-sm font-semibold transition-colors shadow-xs flex items-center gap-2">
        <ArrowLeft className="w-4 h-4" /> Wróć do bazy
      </Link>
    </div>
  );
}
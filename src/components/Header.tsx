import React from 'react';
import instituteHeader from '../assets/institute-header.png.jpeg.png';
import attainXLogo from '../assets/logo.png';

interface HeaderProps {
  onNavigateHome: () => void;
  onNavigateOBEAnalysis: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onNavigateHome,
  onNavigateOBEAnalysis,
}) => {
  return (
    <header className="app-header border-t-4 border-emerald-700 border-b border-slate-200 shadow-xs">
      <div className="app-title-bar app-header-content mx-auto max-w-7xl px-4 py-2 sm:px-6">
        <button
          type="button"
          onClick={onNavigateHome}
          className="app-header-home app-title-button w-fit cursor-pointer rounded text-left transition-colors hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
        >
          <img
            src={attainXLogo}
            alt="AttainX"
            className="block h-auto w-[135px] object-contain sm:w-[170px]"
          />
        </button>

        <img
          src={instituteHeader}
          alt="Manakula Vinayagar Institute of Technology"
          className="app-brand-logo block max-w-full object-contain"
        />

        <button
          type="button"
          onClick={onNavigateOBEAnalysis}
          style={{ fontWeight: 600 }}
          className="app-header-action shrink-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
        >
          CO PO Attainment
        </button>
      </div>
    </header>
  );
};
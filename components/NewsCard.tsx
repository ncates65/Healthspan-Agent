import React from 'react';
import { NewsItem } from '../types';
import { ExternalLink, FileText } from 'lucide-react';

interface NewsCardProps {
  item: NewsItem;
}

const NewsCard: React.FC<NewsCardProps> = ({ item }) => {
  return (
    <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100 hover:shadow-md transition-all duration-300 animate-in fade-in slide-in-from-bottom-4">
      <div className="flex items-center gap-2 mb-3 text-teal-600 text-sm font-medium uppercase tracking-wide">
        <FileText className="w-4 h-4" />
        <span>Research Topic: {item.query}</span>
      </div>
      
      <p className="text-slate-700 mb-4 leading-relaxed text-sm">
        {item.summary}
      </p>

      {item.sources.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <span className="text-xs text-slate-400 font-medium mb-2 block">CITATIONS & SOURCES</span>
          <div className="flex flex-wrap gap-2">
            {item.sources.map((source, idx) => (
              <a
                key={idx}
                href={source.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 bg-slate-50 hover:bg-teal-50 text-slate-600 hover:text-teal-700 px-3 py-1.5 rounded-lg text-xs transition-colors border border-slate-200 hover:border-teal-200 truncate max-w-[200px]"
              >
                <ExternalLink className="w-3 h-3 flex-shrink-0" />
                <span className="truncate">{source.title || 'Source'}</span>
              </a>
            ))}
          </div>
        </div>
      )}
      <div className="mt-3 text-right">
          <span className="text-xs text-slate-300">
            {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
      </div>
    </div>
  );
};

export default NewsCard;

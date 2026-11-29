//Webframe is a component that provides a consistent layout for the web app and demo. 
//It includes a header and a main content area. 
//The header can be customized with different chrome, and the main content area can display different children components.
import type { ReactNode } from 'react';

type WebFrameProps = {
    chrome: ReactNode;
    children: ReactNode;
};

export function WebFrame({chrome, children}: WebFrameProps) {
    return (
        <div className="flex flex-col flex-1 min-h-0 min-w-0 overflow-auto">
            <header className="shrink-0">
                {chrome}
            </header>

            <div className="flex flex-col flex-1 min-h-45 min-w-0 overflow-hidden">
                {children}
            </div>
        </div>
    );
}
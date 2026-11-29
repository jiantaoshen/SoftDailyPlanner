//Function for Downloading APK button from the web app. 
//It checks if the apkReleaseUrl is available and renders a button or a disabled button accordingly.
import { Button } from '../../shared/ui/ui';
import { apkReleaseUrl } from './releaseLink';

type DownloadApkProps = {
    compact?: boolean;
    primary?: boolean;
};

export function DownloadApk({
    compact = false,
    primary = false
}: DownloadApkProps) {
    if (!apkReleaseUrl) {
        return (
            <Button
                label="Download APK"
                onPress={() => {}}
                disabled
                compact={compact}
                variant={primary ? 'primary' : 'secondary'}
            />
        );
    }

    return (
        <a
            href={apkReleaseUrl}
            className={`inline-flex items-center justify-center box-border min-h-10.75 rounded-[5px] text-[15px] font-bold no-underline ${
                primary
                    ? 'bg-accent-fill text-accent-foreground'
                    : 'bg-panel text-accent'
            } ${compact ? 'px-3' : 'px-4'} py-3`}
        >
            Download APK
        </a>
    );
}
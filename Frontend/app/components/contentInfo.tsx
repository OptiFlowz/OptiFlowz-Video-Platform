import { memo } from "react";
import { formatDate, formatViews } from "~/functions";
import { translateContentTitle, useI18n } from "~/i18n";

type Props = {
    title: string,
    people: { name: string }[],
    views?: number,
    date: string,
    uploaderName: string
}

function ContentInfo(props: Props){
    const { t } = useI18n();
    const title = translateContentTitle(props.title);

    return (
        <div className="info">
            <h2 title={title}>{title}</h2>
            <p className="author">{props.people?.map(person => person.name).join(", ") || props.uploaderName || t("unknownSpeakers")}</p>

            <span className="flex gap-1.5">
                {props.views !== undefined && <p className="views">{formatViews(props.views)}</p>}
                <p className="date">{formatDate(props.date)}</p>
            </span>
        </div>
    );
}

export default memo(ContentInfo);

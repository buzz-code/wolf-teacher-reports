import fs from 'fs';
import path from 'path';
import archiver from 'archiver';
import temp from 'temp';
import moment from 'moment';
import { downloadFileFromStream, getFileName, getPdfStreamFromHtml, renderEjsTemplate } from '../../common-modules/server/utils/template';
import { getDiaryDataByGroupId } from './queryHelper';

temp.track();

const templatesDir = path.join(__dirname, '..', '..', 'public', 'templates');

const getFilenameFromGroup = ({ klass, teacher, lesson }) => `יומן נוכחות ${klass?.name || ''}_${teacher?.name || ''}_${lesson?.name || ''}`;

export async function getDiaryStream(groupId, lessonCount = 8) {
    const templatePath = path.join(templatesDir, "diary.ejs");
    const templateData = await getDiaryDataByGroupId(groupId);
    templateData.lessonCount = lessonCount;
    const html = await renderEjsTemplate(templatePath, templateData);
    const fileStream = await getPdfStreamFromHtml(html);
    const filename = getFilenameFromGroup(templateData.group);
    return { fileStream, filename };
}

export async function getDiaryZipStream(groups, lessonCount = 8) {
    const archive = archiver('zip');
    var tempStream = temp.createWriteStream({ suffix: '.zip' });
    archive.pipe(tempStream);

    for await (const group of groups) {
        const { fileStream, filename } = await getDiaryStream(group.id, lessonCount);
        archive.append(fileStream, { name: getFileName(filename, 'pdf') });
    }
    await archive.finalize();
    tempStream.close();
    return { fileStream: fs.createReadStream(tempStream.path), filename: 'יומנים' };
}

const commonExportTemplate = path.join(__dirname, '..', '..', 'common-modules', 'templates', 'export.ejs');
// Full page width and a smaller font, so wide tables (e.g. a teacher with both hulia and ofek reports) keep every column
const fitToPageStyle = '<style>.container{width:100%;max-width:none;} body{font-size:10px;} table,th,td{padding:2px;} th{border-width:2px;}</style>';

export function exportFitToPagePdf(req, res) {
    const { data, columns, fileName } = req.body;
    const templateData = { data, columns, title: fileName, printedAt: moment().format('DD/MM/yyyy hh:mm:ss') };
    renderEjsTemplate(commonExportTemplate, templateData)
        .then(html => getPdfStreamFromHtml(html.replace('</head>', fitToPageStyle + '</head>'), { orientation: 'landscape' }))
        .then(fileStream => downloadFileFromStream(fileStream, fileName, 'pdf', res))
        .catch(err => res.status(500).json({ message: err.message }));
}

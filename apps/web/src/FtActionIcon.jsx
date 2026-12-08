import React from 'react';
const paths={
 save:'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2z M7 3v6h10V3 M7 21v-8h10v8',
 edit:'M12 20h9 M16 4l4 4 M4 16l-1 5 5-1L20 8a2.8 2.8 0 0 0-4-4L4 16z',
 send:'M22 2L7 13 M22 2L15 22l-4-9L2 9z',
 preview:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
 delete:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
 back:'M19 12H5 M12 5l-7 7 7 7'
};
export default function FtActionIcon({kind}){
 if(!paths[kind])return null;
 return <svg className="ft-action-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={paths[kind]}/></svg>;
}

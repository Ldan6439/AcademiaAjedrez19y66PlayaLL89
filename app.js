const start = ["♜","♞","♝","♛","♚","♝","♞","♜"];
const board = document.getElementById("heroBoard");
if(board){
  const rows = [start,Array(8).fill("♟"),...Array.from({length:4},()=>Array(8).fill("")),Array(8).fill("♙"),["♖","♘","♗","♕","♔","♗","♘","♖"]];
  rows.forEach((row,r)=>row.forEach((piece,c)=>{
    const cell=document.createElement("div");
    cell.className="square "+((r+c)%2===0?"light":"dark");
    if(piece){const span=document.createElement("span");span.textContent=piece;span.className=r<2?"piece-black":"piece-white";cell.appendChild(span)}
    board.appendChild(cell);
  }));
}
const form=document.getElementById("demoForm");
if(form) form.addEventListener("submit",e=>{
  e.preventDefault();
  const value=document.getElementById("answer").value.trim().toLocaleLowerCase("es");
  const feedback=document.getElementById("feedback");
  feedback.textContent=["caballo","knight"].includes(value)?"¡Correcto! El símbolo ♞ representa un caballo.":"Inténtalo de nuevo. Esta pieza se llama caballo.";
  feedback.style.color=["caballo","knight"].includes(value)?"#26734b":"#9a633b";
});
document.getElementById("loginButton")?.addEventListener("click",()=>alert("El acceso de alumnos y administradores se habilitará al conectar la autenticación."));
